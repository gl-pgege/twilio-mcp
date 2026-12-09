import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PrismaClient, type Call as CallRecord } from '@twilio-mcp/database';
import {
  isTerminalStatus,
  terminalCallStatuses,
  type AgentFallback,
  type Call,
  type CallDetail,
  type CallStatus,
  type ListCalls,
  type NewCallEvent,
  type PlaceCall,
  type ResponderMode,
  type TranscriptEntry,
  type WaitForEvents,
} from '@twilio-mcp/contracts';
import { env } from '../../config/env.js';
import { CallEventLog } from './call-event-log.js';
import { createRuntime, replayEvents, type CallRuntime } from './call-runtime.js';
import {
  providerStatusMap,
  type AutopilotDriver,
  type TelephonyProvider,
  type VoiceSession,
} from './ports.js';

const MAX_FILLERS_PER_TURN = 3;
const MAX_HOLD_MS = 4_000;
const HEARTBEAT_MS = 5_000;
const openStatuses = { notIn: [...terminalCallStatuses] };

export const estimateSpeechMs = (text: string) =>
  800 + text.trim().split(/\s+/).filter(Boolean).length * 400;

export const isAllowedDestination = (to: string, allowed: string[]) =>
  allowed.some((rule) => rule === '*' || to.startsWith(rule));

const toCall = (record: CallRecord): Call => ({
  id: record.id,
  to: record.to,
  from: record.from,
  goal: record.goal,
  context: record.context,
  responder: record.responder as ResponderMode,
  fallback: record.fallback as AgentFallback,
  status: record.status as CallStatus,
  summary: record.summary,
  createdAt: record.createdAt.toISOString(),
  answeredAt: record.answeredAt?.toISOString() ?? null,
  endedAt: record.endedAt?.toISOString() ?? null,
});

const isOpenRecord = (record: CallRecord) => !isTerminalStatus(record.status as CallStatus);

@Injectable()
export class CallsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CallsService.name);
  private readonly runtimes = new Map<string, CallRuntime>();
  private readonly restoring = new Map<string, Promise<CallRuntime>>();
  private readonly orphanTimers = new Set<NodeJS.Timeout>();
  private heartbeat?: NodeJS.Timeout;
  private telephony?: TelephonyProvider;
  private autopilotDriver?: AutopilotDriver;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly log: CallEventLog,
  ) {}

  async onApplicationBootstrap() {
    this.heartbeat = setInterval(() => void this.beat(), HEARTBEAT_MS);
    const open = await this.prisma.call.findMany({ where: { status: openStatuses } });
    await Promise.all(open.map((record) => this.reconcile(record)));
  }

  onApplicationShutdown() {
    clearInterval(this.heartbeat);
    for (const timer of this.orphanTimers) clearTimeout(timer);
    for (const runtime of this.runtimes.values()) this.dispose(runtime);
  }

  registerTelephony(provider: TelephonyProvider) {
    this.telephony = provider;
  }

  registerAutopilot(driver: AutopilotDriver) {
    this.autopilotDriver = driver;
  }

  async placeCall(input: PlaceCall) {
    const telephony = this.telephony;
    if (!telephony) throw new ServiceUnavailableException('No telephony provider is configured');
    if (!isAllowedDestination(input.to, env.ALLOWED_DESTINATIONS)) {
      throw new BadRequestException(
        `${input.to} is not in ALLOWED_DESTINATIONS. Add the number or its prefix to the server configuration`,
      );
    }
    const active = await this.prisma.call.count({ where: { status: openStatuses } });
    if (active >= env.MAX_CONCURRENT_CALLS) {
      throw new ConflictException(`Already running ${active} calls (the limit)`);
    }
    if (input.responder === 'autopilot' && !this.autopilotDriver) {
      throw new ServiceUnavailableException('Autopilot is not configured on this server');
    }

    const record = await this.prisma.call.create({
      data: {
        to: input.to,
        from: telephony.from,
        goal: input.goal,
        context: input.context,
        openingLine: input.opening_line,
        responder: input.responder,
        fallback: input.fallback,
        voice: input.voice,
        language: input.language,
        status: 'queued',
        heartbeatAt: new Date(),
      },
    });
    const runtime = createRuntime(record);
    this.runtimes.set(record.id, runtime);
    await this.emit(runtime.id, { type: 'call.status', data: { status: 'queued' } });

    try {
      const { providerCallId } = await telephony.placeCall({
        callId: record.id,
        to: record.to,
        timeLimitSeconds: env.MAX_CALL_SECONDS,
      });
      runtime.providerCallId = providerCallId;
      const updated = await this.prisma.call.update({
        where: { id: record.id },
        data: { providerCallId },
      });
      return toCall(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.emit(runtime.id, { type: 'call.error', data: { message } });
      await this.finalize(runtime.id, 'failed');
      throw new BadRequestException(`Could not place the call: ${message}`);
    }
  }

  async connectSettings(callId: string) {
    const record = await this.findRecord(callId);
    const greeting = [env.AI_DISCLOSURE, record.openingLine].filter(Boolean).join(' ');
    return {
      greeting,
      voice: record.voice ?? env.DEFAULT_VOICE,
      language: record.language ?? env.DEFAULT_LANGUAGE,
    };
  }

  async isOpen(callId: string) {
    if (this.runtimes.has(callId)) return true;
    const record = await this.prisma.call.findUnique({ where: { id: callId } });
    return record ? isOpenRecord(record) : false;
  }

  async attachSession(callId: string, session: VoiceSession, reconnect = false) {
    const runtime = await this.live(callId);
    runtime.session = session;
    runtime.callerSpeaking = false;
    if (reconnect) {
      await this.emit(callId, { type: 'call.reconnected', data: {} });
      if (runtime.awaitingReply) this.resumeTurn(runtime);
    } else {
      const { greeting } = await this.connectSettings(callId);
      if (greeting) {
        runtime.transcript.push({ speaker: 'assistant', text: greeting });
        await this.emit(callId, {
          type: 'assistant.said',
          data: { text: greeting, by: runtime.mode },
        });
      }
    }
    for (const chunk of runtime.pending.splice(0)) this.send(runtime, chunk.token, chunk.last);
  }

  detachSession(callId: string, session: VoiceSession) {
    const runtime = this.runtimes.get(callId);
    if (runtime?.session !== session) return;
    runtime.session = undefined;
    this.dispose(runtime);
  }

  async onCallerSpeechStarted(callId: string) {
    const runtime = await this.live(callId);
    runtime.callerSpeaking = true;
    clearTimeout(runtime.fillerTimer);
    runtime.fillerTimer = undefined;
    runtime.autopilot?.abort();
    clearTimeout(runtime.holdTimer);
    runtime.holdTimer = setTimeout(() => this.releaseHeld(runtime), MAX_HOLD_MS);
  }

  async onCallerSpeech(callId: string, text: string) {
    const runtime = await this.live(callId);
    runtime.transcript.push({ speaker: 'caller', text });
    await this.emit(callId, { type: 'caller.utterance', data: { text } });
    const hadHeld = runtime.held.length > 0;
    this.releaseHeld(runtime);
    if (runtime.ending) return;
    if (runtime.mode === 'autopilot') void this.runAutopilot(runtime);
    else this.startAgentTurn(runtime, hadHeld);
  }

  async onCallerInterrupt(callId: string, heardUntil: string) {
    const runtime = await this.live(callId);
    runtime.autopilot?.abort();
    const last = runtime.transcript.at(-1);
    if (last?.speaker === 'assistant' && heardUntil) last.text = `${heardUntil}…`;
    await this.emit(callId, { type: 'caller.interrupted', data: { heardUntil } });
  }

  async onCallerDigit(callId: string, digit: string) {
    await this.emit(callId, { type: 'caller.dtmf', data: { digit } });
  }

  async onSessionError(callId: string, message: string) {
    await this.emit(callId, { type: 'call.error', data: { message } });
  }

  async say(callId: string, text: string, endCallAfter = false) {
    const runtime = await this.live(callId);
    if (runtime.ending) throw new ConflictException('The call is ending');
    runtime.autopilot?.abort();
    this.clearTimers(runtime);
    runtime.awaitingReply = false;
    const held = !!runtime.session && runtime.callerSpeaking;
    this.send(runtime, text, true);
    runtime.transcript.push({ speaker: 'assistant', text });
    await this.emit(callId, { type: 'assistant.said', data: { text, by: 'agent' } });
    if (endCallAfter) this.hangupAfterSpeech(runtime, text);
    return { queued: !runtime.session, held };
  }

  async sendDigits(callId: string, digits: string, by: ResponderMode = 'agent') {
    const runtime = await this.live(callId);
    if (!runtime.session) throw new ConflictException('The call is not connected yet');
    runtime.session.sendDigits(digits);
    await this.emit(callId, { type: 'assistant.digits', data: { digits, by } });
  }

  async setResponder(
    callId: string,
    mode: ResponderMode,
    instructions?: string,
    reason = 'requested',
  ) {
    const runtime = await this.live(callId);
    if (mode === 'autopilot' && !this.autopilotDriver) {
      throw new ServiceUnavailableException('Autopilot is not configured on this server');
    }
    if (instructions) await this.addInstruction(runtime, instructions);
    if (runtime.mode !== mode) {
      runtime.mode = mode;
      await this.prisma.call.update({ where: { id: callId }, data: { responder: mode } });
      await this.emit(callId, { type: 'responder.changed', data: { mode, reason } });
    }
    if (mode === 'agent') {
      runtime.autopilot?.abort();
    } else if (runtime.awaitingReply) {
      void this.runAutopilot(runtime);
    }
  }

  async sendInstruction(callId: string, text: string) {
    const runtime = await this.live(callId);
    await this.addInstruction(runtime, text);
    for (const resolve of runtime.supervisorWaiters.splice(0)) resolve(text);
  }

  async hangup(callId: string) {
    const record = await this.findRecord(callId);
    if (!isOpenRecord(record)) return toCall(record);
    const runtime = await this.live(callId);
    runtime.ending = true;
    this.clearTimers(runtime);
    runtime.autopilot?.abort();
    runtime.session?.end();
    if (runtime.providerCallId && this.telephony) {
      await this.telephony.hangup(runtime.providerCallId).catch((error: unknown) => {
        this.logger.warn(`Hangup failed for ${callId}: ${String(error)}`);
      });
    } else {
      await this.finalize(callId, 'canceled');
    }
    return toCall(await this.findRecord(callId));
  }

  async onProviderStatus(callId: string, providerStatus: string) {
    const status = providerStatusMap[providerStatus];
    if (!status) return;
    const record = await this.prisma.call.findUnique({ where: { id: callId } });
    if (!record || !isOpenRecord(record) || record.status === status) return;
    await this.prisma.call.update({
      where: { id: callId },
      data: {
        status,
        ...(status === 'in-progress' && !record.answeredAt ? { answeredAt: new Date() } : {}),
      },
    });
    await this.emit(callId, { type: 'call.status', data: { status } });
    if (isTerminalStatus(status)) await this.finalize(callId, status);
  }

  async waitForEvents(input: WaitForEvents, signal?: AbortSignal) {
    const callId = input.call_id === '*' ? undefined : input.call_id;
    if (callId) await this.findRecord(callId);
    const after = input.after ?? (callId ? 0 : await this.log.latestSeq());
    const events = await this.log.wait({ callId, after }, input.timeout_ms, signal);
    const cursor = events.at(-1)?.seq ?? after;
    const status = callId ? (await this.findRecord(callId)).status : undefined;
    return { events, cursor, ...(status ? { status } : {}) };
  }

  async getCall(callId: string): Promise<CallDetail> {
    const record = await this.findRecord(callId);
    const events = await this.log.list({ callId, after: 0, limit: 2_000 });
    const transcript = events.flatMap((event): TranscriptEntry[] => {
      if (event.type === 'caller.utterance') {
        return [{ speaker: 'caller', text: event.data.text, at: event.at }];
      }
      if (event.type === 'assistant.said') {
        return [{ speaker: event.data.by, text: event.data.text, at: event.at }];
      }
      return [];
    });
    const cursor = events.at(-1)?.seq ?? 0;
    return { ...toCall(record), live: isOpenRecord(record), transcript, cursor };
  }

  async listCalls({ status, limit }: ListCalls) {
    const where =
      status === 'active'
        ? { status: openStatuses }
        : status === 'ended'
          ? { status: { in: [...terminalCallStatuses] } }
          : {};
    const records = await this.prisma.call.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return records.map(toCall);
  }

  private async reconcile(record: CallRecord) {
    if (this.telephony && record.providerCallId) {
      try {
        const providerStatus = await this.telephony.getStatus(record.providerCallId);
        const status = providerStatusMap[providerStatus];
        if (status && isTerminalStatus(status)) {
          await this.onProviderStatus(record.id, providerStatus);
          return;
        }
      } catch (error) {
        this.logger.warn(`Could not check call ${record.id} after restart: ${String(error)}`);
      }
    }
    this.scheduleOrphanCheck(record.id);
  }

  private scheduleOrphanCheck(callId: string) {
    const timer = setTimeout(() => {
      this.orphanTimers.delete(timer);
      void this.closeIfOrphaned(callId);
    }, env.RECONNECT_GRACE_MS);
    this.orphanTimers.add(timer);
  }

  private async closeIfOrphaned(callId: string) {
    if (this.runtimes.get(callId)?.session) return;
    const record = await this.prisma.call.findUnique({ where: { id: callId } });
    if (!record || !isOpenRecord(record)) return;
    const lastSeen = (record.heartbeatAt ?? record.createdAt).getTime();
    if (Date.now() - lastSeen < env.RECONNECT_GRACE_MS) {
      this.scheduleOrphanCheck(callId);
      return;
    }
    this.logger.warn(`Call ${callId} is not served by any running server; closing it`);
    await this.emit(callId, {
      type: 'call.error',
      data: { message: 'The voice connection was lost during a server restart' },
    });
    if (record.providerCallId && this.telephony) await this.hangup(callId);
    else await this.finalize(callId, 'failed');
  }

  private async beat() {
    const ids = [...this.runtimes.keys()];
    if (!ids.length) return;
    await this.prisma.call
      .updateMany({ where: { id: { in: ids } }, data: { heartbeatAt: new Date() } })
      .catch((error: unknown) => this.logger.warn(`Heartbeat failed: ${String(error)}`));
  }

  private resumeTurn(runtime: CallRuntime) {
    if (runtime.mode === 'autopilot') void this.runAutopilot(runtime);
    else this.startAgentTurn(runtime);
  }

  private startAgentTurn(runtime: CallRuntime, skipFiller = false) {
    this.clearTimers(runtime);
    runtime.awaitingReply = true;
    runtime.fillersThisTurn = 0;
    if (env.FILLER_DELAY_MS > 0 && !skipFiller) {
      runtime.fillerTimer = setTimeout(() => void this.speakFiller(runtime), env.FILLER_DELAY_MS);
    }
    runtime.agentTimer = setTimeout(() => void this.onAgentTimeout(runtime), env.AGENT_TIMEOUT_MS);
  }

  private async onAgentTimeout(runtime: CallRuntime) {
    if (!runtime.awaitingReply || runtime.ending) return;
    if (runtime.fallback === 'autopilot' && this.autopilotDriver) {
      await this.setResponder(runtime.id, 'autopilot', undefined, 'agent_timeout');
      return;
    }
    if (runtime.fillersThisTurn < MAX_FILLERS_PER_TURN) await this.speakFiller(runtime);
    runtime.agentTimer = setTimeout(() => void this.onAgentTimeout(runtime), env.AGENT_TIMEOUT_MS);
  }

  private async speakFiller(runtime: CallRuntime) {
    if (!runtime.awaitingReply || !runtime.session || runtime.callerSpeaking) return;
    if (!env.FILLER_PHRASES.length) return;
    const text = env.FILLER_PHRASES[runtime.fillersThisTurn % env.FILLER_PHRASES.length];
    runtime.fillersThisTurn += 1;
    runtime.session.speak(text, true);
    await this.emit(runtime.id, { type: 'assistant.filler', data: { text } });
  }

  private async runAutopilot(runtime: CallRuntime) {
    const driver = this.autopilotDriver;
    if (!driver || runtime.ending) return;
    this.clearTimers(runtime);
    runtime.awaitingReply = false;
    runtime.autopilot ??= driver.start({
      call: { to: runtime.to, goal: runtime.goal, context: runtime.context },
      transcript: () => runtime.transcript,
      instructions: () => runtime.instructions,
      speak: (token, last) => this.send(runtime, token, last),
      said: (text) => {
        runtime.transcript.push({ speaker: 'assistant', text });
        void this.emit(runtime.id, { type: 'assistant.said', data: { text, by: 'autopilot' } });
      },
      sendDigits: (digits) =>
        void this.sendDigits(runtime.id, digits, 'autopilot').catch(() => undefined),
      endCall: () => {
        const last = runtime.transcript.at(-1);
        this.hangupAfterSpeech(runtime, last?.speaker === 'assistant' ? last.text : '');
      },
      askSupervisor: (question) => this.askSupervisor(runtime, question),
    });
    try {
      await runtime.autopilot.respond();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Autopilot failed on ${runtime.id}: ${message}`);
      await this.emit(runtime.id, {
        type: 'call.error',
        data: { message: `autopilot: ${message}` },
      });
      if (runtime.mode === 'autopilot') this.startAgentTurn(runtime);
    }
  }

  private async askSupervisor(runtime: CallRuntime, question: string) {
    await this.emit(runtime.id, { type: 'autopilot.question', data: { question } });
    if (env.SUPERVISOR_WAIT_MS === 0) return null;
    return new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => {
        runtime.supervisorWaiters = runtime.supervisorWaiters.filter((waiter) => waiter !== answer);
        resolve(null);
      }, env.SUPERVISOR_WAIT_MS);
      const answer = (text: string) => {
        clearTimeout(timer);
        resolve(text);
      };
      runtime.supervisorWaiters.push(answer);
    });
  }

  private async addInstruction(runtime: CallRuntime, text: string) {
    runtime.instructions.push(text);
    await this.emit(runtime.id, { type: 'supervisor.instruction', data: { text } });
  }

  private send(runtime: CallRuntime, token: string, last: boolean) {
    if (!runtime.session) runtime.pending.push({ token, last });
    else if (runtime.callerSpeaking) runtime.held.push({ token, last });
    else runtime.session.speak(token, last);
  }

  private releaseHeld(runtime: CallRuntime) {
    clearTimeout(runtime.holdTimer);
    runtime.holdTimer = undefined;
    runtime.callerSpeaking = false;
    for (const chunk of runtime.held.splice(0)) this.send(runtime, chunk.token, chunk.last);
  }

  private hangupAfterSpeech(runtime: CallRuntime, text: string) {
    runtime.ending = true;
    this.clearTimers(runtime);
    setTimeout(() => void this.hangup(runtime.id), text ? estimateSpeechMs(text) : 0);
  }

  private async finalize(callId: string, status: CallStatus) {
    const runtime = this.runtimes.get(callId) ?? (await this.restore(callId));
    this.runtimes.delete(callId);
    this.dispose(runtime);
    for (const resolve of runtime.supervisorWaiters.splice(0)) resolve('The call has ended.');
    const summary = await this.summarize(runtime);
    await this.prisma.call.update({
      where: { id: callId },
      data: { status, endedAt: new Date(), summary },
    });
    await this.emit(callId, { type: 'call.ended', data: { status, summary } });
  }

  private async summarize(runtime: CallRuntime) {
    if (!this.autopilotDriver || !runtime.transcript.some((line) => line.speaker === 'caller')) {
      return null;
    }
    try {
      return await this.autopilotDriver.summarize(
        { to: runtime.to, goal: runtime.goal, context: runtime.context },
        runtime.transcript,
      );
    } catch (error) {
      this.logger.warn(`Summary failed for ${runtime.id}: ${String(error)}`);
      return null;
    }
  }

  private clearTimers(runtime: CallRuntime) {
    clearTimeout(runtime.fillerTimer);
    clearTimeout(runtime.agentTimer);
    runtime.fillerTimer = undefined;
    runtime.agentTimer = undefined;
  }

  private dispose(runtime: CallRuntime) {
    this.clearTimers(runtime);
    clearTimeout(runtime.holdTimer);
    runtime.holdTimer = undefined;
    runtime.autopilot?.abort();
  }

  private emit(callId: string, event: NewCallEvent) {
    return this.log.append(callId, event);
  }

  private async live(callId: string) {
    const existing = this.runtimes.get(callId);
    if (existing) return existing;
    const record = await this.findRecord(callId);
    if (!isOpenRecord(record)) throw new NotFoundException(`Call ${callId} is not active`);
    const runtime = await this.restore(callId);
    this.runtimes.set(callId, runtime);
    return runtime;
  }

  private restore(callId: string) {
    const inFlight = this.restoring.get(callId);
    if (inFlight) return inFlight;
    const restoring = (async () => {
      const record = await this.findRecord(callId);
      const events = await this.log.list({ callId, after: 0, limit: 5_000 });
      return replayEvents(createRuntime(record), events);
    })().finally(() => this.restoring.delete(callId));
    this.restoring.set(callId, restoring);
    return restoring;
  }

  private async findRecord(callId: string) {
    const record = await this.prisma.call.findUnique({ where: { id: callId } });
    if (!record) throw new NotFoundException(`Call ${callId} not found`);
    return record;
  }
}
