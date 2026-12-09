import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  type OnModuleInit,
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
import {
  providerStatusMap,
  type AutopilotDriver,
  type AutopilotSession,
  type TelephonyProvider,
  type TranscriptLine,
  type VoiceSession,
} from './ports.js';

interface CallRuntime {
  id: string;
  to: string;
  goal: string;
  context: string;
  mode: ResponderMode;
  fallback: AgentFallback;
  providerCallId?: string;
  session?: VoiceSession;
  pending: string[];
  awaitingReply: boolean;
  fillersThisTurn: number;
  fillerTimer?: NodeJS.Timeout;
  agentTimer?: NodeJS.Timeout;
  autopilot?: AutopilotSession;
  instructions: string[];
  transcript: TranscriptLine[];
  supervisorWaiters: ((answer: string) => void)[];
  ending: boolean;
}

const MAX_FILLERS_PER_TURN = 3;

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

@Injectable()
export class CallsService implements OnModuleInit {
  private readonly logger = new Logger(CallsService.name);
  private readonly runtimes = new Map<string, CallRuntime>();
  private telephony?: TelephonyProvider;
  private autopilotDriver?: AutopilotDriver;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly log: CallEventLog,
  ) {}

  async onModuleInit() {
    await this.prisma.call.updateMany({
      where: { status: { notIn: [...terminalCallStatuses] } },
      data: { status: 'failed', endedAt: new Date() },
    });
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
    if (this.runtimes.size >= env.MAX_CONCURRENT_CALLS) {
      throw new ConflictException(`Already running ${this.runtimes.size} calls (the limit)`);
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
      },
    });
    const runtime: CallRuntime = {
      id: record.id,
      to: record.to,
      goal: record.goal,
      context: record.context,
      mode: input.responder,
      fallback: input.fallback,
      pending: [],
      awaitingReply: false,
      fillersThisTurn: 0,
      instructions: [],
      transcript: [],
      supervisorWaiters: [],
      ending: false,
    };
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

  isLive(callId: string) {
    return this.runtimes.has(callId);
  }

  async attachSession(callId: string, session: VoiceSession, greeting: string) {
    const runtime = this.runtime(callId);
    runtime.session = session;
    if (greeting) {
      runtime.transcript.push({ speaker: 'assistant', text: greeting });
      await this.emit(callId, {
        type: 'assistant.said',
        data: { text: greeting, by: runtime.mode },
      });
    }
    for (const text of runtime.pending.splice(0)) session.speak(text, true);
  }

  detachSession(callId: string, session: VoiceSession) {
    const runtime = this.runtimes.get(callId);
    if (runtime?.session !== session) return;
    runtime.session = undefined;
    this.clearTimers(runtime);
    runtime.autopilot?.abort();
  }

  async onCallerSpeech(callId: string, text: string) {
    const runtime = this.runtime(callId);
    runtime.transcript.push({ speaker: 'caller', text });
    await this.emit(callId, { type: 'caller.utterance', data: { text } });
    if (runtime.ending) return;
    if (runtime.mode === 'autopilot') void this.runAutopilot(runtime);
    else this.startAgentTurn(runtime);
  }

  async onCallerInterrupt(callId: string, heardUntil: string) {
    const runtime = this.runtime(callId);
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
    const runtime = this.runtime(callId);
    if (runtime.ending) throw new ConflictException('The call is ending');
    runtime.autopilot?.abort();
    this.clearTimers(runtime);
    runtime.awaitingReply = false;
    this.speak(runtime, text);
    runtime.transcript.push({ speaker: 'assistant', text });
    await this.emit(callId, { type: 'assistant.said', data: { text, by: 'agent' } });
    if (endCallAfter) this.hangupAfterSpeech(runtime, text);
    return { queued: !runtime.session };
  }

  async sendDigits(callId: string, digits: string, by: ResponderMode = 'agent') {
    const runtime = this.runtime(callId);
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
    const runtime = this.runtime(callId);
    if (mode === 'autopilot' && !this.autopilotDriver) {
      throw new ServiceUnavailableException('Autopilot is not configured on this server');
    }
    if (instructions) runtime.instructions.push(instructions);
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
    const runtime = this.runtime(callId);
    runtime.instructions.push(text);
    for (const resolve of runtime.supervisorWaiters.splice(0)) resolve(text);
    await this.emit(callId, { type: 'supervisor.instruction', data: { text } });
  }

  async hangup(callId: string) {
    const runtime = this.runtimes.get(callId);
    if (!runtime) return toCall(await this.findRecord(callId));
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
    if (!record || isTerminalStatus(record.status as CallStatus) || record.status === status)
      return;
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
    const call = toCall(await this.findRecord(callId));
    const events = await this.log.list({ callId, after: 0, limit: 2_000 });
    const transcript = events.flatMap((event): TranscriptEntry[] => {
      if (event.type === 'caller.utterance')
        return [{ speaker: 'caller', text: event.data.text, at: event.at }];
      if (event.type === 'assistant.said')
        return [{ speaker: event.data.by, text: event.data.text, at: event.at }];
      return [];
    });
    const cursor = events.at(-1)?.seq ?? 0;
    return { ...call, live: this.isLive(callId), transcript, cursor };
  }

  async listCalls({ status, limit }: ListCalls) {
    const terminal = [...terminalCallStatuses];
    const where =
      status === 'active'
        ? { status: { notIn: terminal } }
        : status === 'ended'
          ? { status: { in: terminal } }
          : {};
    const records = await this.prisma.call.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return records.map(toCall);
  }

  private startAgentTurn(runtime: CallRuntime) {
    this.clearTimers(runtime);
    runtime.awaitingReply = true;
    runtime.fillersThisTurn = 0;
    if (env.FILLER_DELAY_MS > 0) {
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
    if (!runtime.awaitingReply || !runtime.session || !env.FILLER_PHRASES.length) return;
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
      speak: (token, last) => runtime.session?.speak(token, last),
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

  private speak(runtime: CallRuntime, text: string) {
    if (runtime.session) runtime.session.speak(text, true);
    else runtime.pending.push(text);
  }

  private hangupAfterSpeech(runtime: CallRuntime, text: string) {
    runtime.ending = true;
    this.clearTimers(runtime);
    setTimeout(() => void this.hangup(runtime.id), text ? estimateSpeechMs(text) : 0);
  }

  private async finalize(callId: string, status: CallStatus) {
    const runtime = this.runtimes.get(callId);
    this.runtimes.delete(callId);
    if (runtime) {
      this.clearTimers(runtime);
      runtime.autopilot?.abort();
      for (const resolve of runtime.supervisorWaiters.splice(0)) resolve('The call has ended.');
    }
    const summary = await this.summarize(runtime);
    await this.prisma.call.update({
      where: { id: callId },
      data: { status, endedAt: new Date(), summary },
    });
    await this.emit(callId, { type: 'call.ended', data: { status, summary } });
  }

  private async summarize(runtime?: CallRuntime) {
    if (
      !runtime ||
      !this.autopilotDriver ||
      !runtime.transcript.some((line) => line.speaker === 'caller')
    ) {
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

  private emit(callId: string, event: NewCallEvent) {
    return this.log.append(callId, event);
  }

  private runtime(callId: string) {
    const runtime = this.runtimes.get(callId);
    if (!runtime) throw new NotFoundException(`Call ${callId} is not active`);
    return runtime;
  }

  private async findRecord(callId: string) {
    const record = await this.prisma.call.findUnique({ where: { id: callId } });
    if (!record) throw new NotFoundException(`Call ${callId} not found`);
    return record;
  }
}
