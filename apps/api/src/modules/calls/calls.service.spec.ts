import { CallEventLog } from './call-event-log.js';
import { CallsService, estimateSpeechMs, isAllowedDestination } from './calls.service.js';
import { fakePrisma } from './fake-prisma.spec-helper.js';
import type {
  AutopilotContext,
  AutopilotDriver,
  TelephonyProvider,
  VoiceSession,
} from './ports.js';

vi.mock('../../config/env.js', () => ({
  env: {
    ALLOWED_DESTINATIONS: ['+1416'],
    MAX_CONCURRENT_CALLS: 3,
    MAX_CALL_SECONDS: 600,
    AI_DISCLOSURE: 'Hi, this is an AI assistant.',
    DEFAULT_LANGUAGE: 'en-US',
    FILLER_DELAY_MS: 1_000,
    FILLER_PHRASES: ['One moment.'],
    AGENT_TIMEOUT_MS: 5_000,
    SUPERVISOR_WAIT_MS: 2_000,
    RECONNECT_GRACE_MS: 30_000,
  },
}));

const flush = () => new Promise((resolve) => setImmediate(resolve));

const setup = (options: { autopilot?: boolean } = {}) => {
  const { prisma } = fakePrisma();
  const log = new CallEventLog(prisma);
  const service = new CallsService(prisma, log);
  const telephony: TelephonyProvider = {
    from: '+15550000000',
    placeCall: vi.fn(async () => ({ providerCallId: 'CA123' })),
    hangup: vi.fn(async () => undefined),
    getStatus: vi.fn(async () => 'in-progress'),
  };
  service.registerTelephony(telephony);
  const contexts: AutopilotContext[] = [];
  const respond = vi.fn(async () => {
    const context = contexts.at(-1)!;
    context.speak('Sure.', true);
    context.said('Sure.');
  });
  const abort = vi.fn();
  if (options.autopilot) {
    const driver: AutopilotDriver = {
      start: (context) => {
        contexts.push(context);
        return { respond, abort };
      },
      summarize: vi.fn(async () => 'Booked for 7pm.'),
    };
    service.registerAutopilot(driver);
  }
  const session: VoiceSession = { speak: vi.fn(), sendDigits: vi.fn(), end: vi.fn() };
  const types = async (callId: string) =>
    (await log.list({ callId, after: 0 })).map((event) => event.type);
  return { service, prisma, log, telephony, session, respond, abort, contexts, types };
};

const place = (
  service: CallsService,
  responder: 'agent' | 'autopilot' = 'agent',
  fallback: 'autopilot' | 'filler' = 'filler',
) =>
  service.placeCall({ to: '+14165550123', goal: 'Book a table', context: '', responder, fallback });

describe('destination rules', () => {
  it('matches prefixes and wildcard', () => {
    expect(isAllowedDestination('+14165550123', ['+1416'])).toBe(true);
    expect(isAllowedDestination('+12125550123', ['+1416'])).toBe(false);
    expect(isAllowedDestination('+12125550123', ['*'])).toBe(true);
    expect(isAllowedDestination('+12125550123', [])).toBe(false);
  });

  it('estimates speech time from word count', () => {
    expect(estimateSpeechMs('one two three')).toBe(2_000);
  });
});

describe('CallsService', () => {
  afterEach(() => vi.useRealTimers());

  it('rejects destinations outside the allowlist without dialing', async () => {
    const { service, telephony } = setup();
    await expect(
      service.placeCall({
        to: '+12125550123',
        goal: 'x',
        context: '',
        responder: 'agent',
        fallback: 'filler',
      }),
    ).rejects.toThrow(/ALLOWED_DESTINATIONS/);
    expect(telephony.placeCall).not.toHaveBeenCalled();
  });

  it('enforces the concurrent call limit', async () => {
    const { service } = setup();
    await place(service);
    await place(service);
    await place(service);
    await expect(place(service)).rejects.toThrow(/limit/);
  });

  it('refuses autopilot calls when no autopilot is registered', async () => {
    const { service } = setup();
    await expect(place(service, 'autopilot')).rejects.toThrow(/Autopilot/);
  });

  it('queues agent speech until the voice session connects, then flushes it', async () => {
    const { service, session } = setup();
    const call = await place(service);
    expect(await service.say(call.id, 'Hello there')).toMatchObject({ queued: true });
    await service.attachSession(call.id, session);
    expect(session.speak).toHaveBeenCalledWith('Hello there', true);
  });

  it('speaks a filler when the agent is slow, and not when it replies in time', async () => {
    vi.useFakeTimers();
    const { service, session, types } = setup();
    const call = await place(service);
    await service.attachSession(call.id, session);

    await service.onCallerSpeech(call.id, 'Hello?');
    await service.say(call.id, 'Hi! I am calling to book a table.');
    await vi.advanceTimersByTimeAsync(1_500);
    expect(await types(call.id)).not.toContain('assistant.filler');

    await service.onCallerSpeech(call.id, 'For how many?');
    await vi.advanceTimersByTimeAsync(1_100);
    expect(session.speak).toHaveBeenLastCalledWith('One moment.', true);
    expect(await types(call.id)).toContain('assistant.filler');
  });

  it('records but does not answer speech once the call is ending', async () => {
    vi.useFakeTimers();
    const { service, session, types } = setup();
    const call = await place(service);
    await service.attachSession(call.id, session);
    await service.say(call.id, 'Goodbye!', true);
    await service.onCallerSpeech(call.id, 'Wait, one more thing');
    await vi.advanceTimersByTimeAsync(1_500);
    const recorded = await types(call.id);
    expect(recorded).toContain('caller.utterance');
    expect(recorded).not.toContain('assistant.filler');
  });

  it('hands the call to autopilot when the agent times out', async () => {
    vi.useFakeTimers();
    const { service, session, respond, types } = setup({ autopilot: true });
    const call = await place(service, 'agent', 'autopilot');
    await service.attachSession(call.id, session);
    await service.onCallerSpeech(call.id, 'Hello?');
    await vi.advanceTimersByTimeAsync(5_100);
    expect(respond).toHaveBeenCalledTimes(1);
    expect(await types(call.id)).toEqual(
      expect.arrayContaining(['responder.changed', 'assistant.said']),
    );
    expect((await service.getCall(call.id)).responder).toBe('autopilot');
  });

  it('lets the agent take back control and stops the autopilot', async () => {
    const { service, session, abort, respond } = setup({ autopilot: true });
    const call = await place(service, 'autopilot');
    await service.attachSession(call.id, session);
    await service.onCallerSpeech(call.id, 'Hello?');
    await flush();
    expect(respond).toHaveBeenCalledTimes(1);
    await service.setResponder(call.id, 'agent');
    expect(abort).toHaveBeenCalled();
    await service.onCallerSpeech(call.id, 'Are you there?');
    await flush();
    expect(respond).toHaveBeenCalledTimes(1);
  });

  it('answers an autopilot question with the next instruction', async () => {
    const { service, session, contexts } = setup({ autopilot: true });
    const call = await place(service, 'autopilot');
    await service.attachSession(call.id, session);
    await service.onCallerSpeech(call.id, 'What time?');
    await flush();
    const answer = contexts[0].askSupervisor('What time works?');
    await flush();
    await service.sendInstruction(call.id, '7pm');
    expect(await answer).toBe('7pm');
    expect(contexts[0].instructions()).toContain('7pm');
  });

  it('finalizes on a terminal provider status with a summary', async () => {
    const { service, session, types } = setup({ autopilot: true });
    const call = await place(service, 'autopilot');
    await service.attachSession(call.id, session);
    await service.onCallerSpeech(call.id, 'Hello');
    await flush();
    await service.onProviderStatus(call.id, 'in-progress');
    await service.onProviderStatus(call.id, 'completed');
    const ended = await service.getCall(call.id);
    expect(ended).toMatchObject({ status: 'completed', summary: 'Booked for 7pm.', live: false });
    expect((await types(call.id)).at(-1)).toBe('call.ended');
    await service.onProviderStatus(call.id, 'in-progress');
    expect((await service.getCall(call.id)).status).toBe('completed');
  });

  it('long-polls a call and returns a cursor', async () => {
    const { service, session } = setup();
    const call = await place(service);
    await service.attachSession(call.id, session);
    const first = await service.waitForEvents({ call_id: call.id, timeout_ms: 0 });
    const waiting = service.waitForEvents({
      call_id: call.id,
      after: first.cursor,
      timeout_ms: 5_000,
    });
    await service.onCallerSpeech(call.id, 'Hello?');
    const next = await waiting;
    expect(next.events.map((event) => event.type)).toEqual(['caller.utterance']);
    expect(next.cursor).toBeGreaterThan(first.cursor);
  });

  it('holds agent speech while the caller is talking and plays it when they finish', async () => {
    vi.useFakeTimers();
    const { service, session, types } = setup();
    const call = await place(service);
    await service.attachSession(call.id, session);
    vi.mocked(session.speak).mockClear();

    await service.onCallerSpeech(call.id, 'I would like a table');
    await service.onCallerSpeechStarted(call.id);
    expect(await service.say(call.id, 'For how many people?')).toMatchObject({ held: true });
    await vi.advanceTimersByTimeAsync(1_500);
    expect(session.speak).not.toHaveBeenCalled();

    await service.onCallerSpeech(call.id, 'for four on Friday');
    expect(session.speak).toHaveBeenCalledWith('For how many people?', true);
    expect(await types(call.id)).not.toContain('assistant.filler');
  });

  it('releases held speech if the caller never finishes their turn', async () => {
    vi.useFakeTimers();
    const { service, session } = setup();
    const call = await place(service);
    await service.attachSession(call.id, session);
    await service.onCallerSpeechStarted(call.id);
    await service.say(call.id, 'Are you still there?');
    await vi.advanceTimersByTimeAsync(4_100);
    expect(session.speak).toHaveBeenCalledWith('Are you still there?', true);
  });

  it('rebuilds a live call after a restart from the stored events', async () => {
    const first = setup({ autopilot: true });
    const call = await place(first.service, 'agent');
    await first.service.attachSession(call.id, first.session);
    await first.service.onCallerSpeech(call.id, 'Hello?');
    await first.service.say(call.id, 'Hi! Calling about a booking.');
    await first.service.sendInstruction(call.id, 'Prefer 7pm');

    const restarted = new CallsService(first.prisma, first.log);
    const contexts: AutopilotContext[] = [];
    restarted.registerTelephony(first.telephony);
    restarted.registerAutopilot({
      start: (context) => {
        contexts.push(context);
        return { respond: vi.fn(async () => undefined), abort: vi.fn() };
      },
      summarize: vi.fn(async () => null),
    });
    await restarted.setResponder(call.id, 'autopilot');
    await restarted.onCallerSpeech(call.id, 'What time?');
    await flush();
    expect(contexts[0].transcript().map((line) => line.text)).toEqual([
      'Hi, this is an AI assistant.',
      'Hello?',
      'Hi! Calling about a booking.',
      'What time?',
    ]);
    expect(contexts[0].instructions()).toEqual(['Prefer 7pm']);
  });

  it('resumes an unanswered turn when Twilio reconnects', async () => {
    vi.useFakeTimers();
    const first = setup();
    const call = await place(first.service);
    await first.service.attachSession(call.id, first.session);
    await first.service.onCallerSpeech(call.id, 'Hello?');

    const restarted = new CallsService(first.prisma, first.log);
    restarted.registerTelephony(first.telephony);
    const session: VoiceSession = { speak: vi.fn(), sendDigits: vi.fn(), end: vi.fn() };
    await restarted.attachSession(call.id, session, true);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(session.speak).toHaveBeenCalledWith('One moment.', true);
    const recorded = await first.types(call.id);
    expect(recorded).toContain('call.reconnected');
    expect(recorded.filter((type) => type === 'assistant.said')).toHaveLength(1);
  });

  it('reconciles open calls on startup', async () => {
    vi.useFakeTimers();
    const first = setup();
    const running = await place(first.service);
    const ended = await place(first.service);
    const orphan = await place(first.service);
    await first.service.onProviderStatus(orphan.id, 'in-progress');

    const restarted = new CallsService(first.prisma, first.log);
    const telephony: TelephonyProvider = {
      ...first.telephony,
      getStatus: vi.fn(async () => 'in-progress'),
      hangup: vi.fn(async () => undefined),
    };
    vi.mocked(telephony.getStatus)
      .mockResolvedValueOnce('in-progress')
      .mockResolvedValueOnce('completed');
    restarted.registerTelephony(telephony);
    await restarted.onApplicationBootstrap();
    const keepAlive = setInterval(
      () =>
        void first.prisma.call.update({
          where: { id: running.id },
          data: { heartbeatAt: new Date() },
        }),
      5_000,
    );

    expect((await restarted.getCall(ended.id)).status).toBe('completed');
    expect(telephony.hangup).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_100);
    expect(telephony.hangup).toHaveBeenCalledTimes(1);
    expect(await first.types(orphan.id)).toContain('call.error');
    expect(await first.types(running.id)).not.toContain('call.error');
    clearInterval(keepAlive);
    restarted.onApplicationShutdown();
  });
});
