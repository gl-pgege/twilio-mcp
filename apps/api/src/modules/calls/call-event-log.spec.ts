import { CallEventLog } from './call-event-log.js';
import { fakePrisma } from './fake-prisma.spec-helper.js';

const callId = '5b0a8f0e-6c1f-4b5e-9d3a-2f6d7a1c9e11';
const otherId = '0e2c6c3a-1d7e-4f0a-8b3e-5a9b1c2d3e4f';

describe('CallEventLog', () => {
  it('assigns increasing cursors in append order', async () => {
    const log = new CallEventLog(fakePrisma().prisma);
    const [a, b] = await Promise.all([
      log.append(callId, { type: 'caller.utterance', data: { text: 'one' } }),
      log.append(callId, { type: 'caller.utterance', data: { text: 'two' } }),
    ]);
    expect(b.seq).toBeGreaterThan(a.seq);
    expect((await log.list({ callId, after: a.seq })).map((event) => event.seq)).toEqual([b.seq]);
  });

  it('returns existing events without waiting', async () => {
    const log = new CallEventLog(fakePrisma().prisma);
    await log.append(callId, { type: 'call.status', data: { status: 'ringing' } });
    const started = Date.now();
    expect(await log.wait({ callId, after: 0 }, 10_000)).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('wakes a waiter when a matching event arrives and ignores other calls', async () => {
    const log = new CallEventLog(fakePrisma().prisma);
    const waiting = log.wait({ callId, after: 0 }, 10_000);
    await log.append(otherId, { type: 'caller.utterance', data: { text: 'not me' } });
    await log.append(callId, { type: 'caller.utterance', data: { text: 'hello' } });
    const events = await waiting;
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ callId, type: 'caller.utterance', data: { text: 'hello' } });
  });

  it('returns empty after the timeout', async () => {
    const log = new CallEventLog(fakePrisma().prisma);
    expect(await log.wait({ callId, after: 0 }, 20)).toEqual([]);
  });

  it('stops waiting when aborted', async () => {
    const log = new CallEventLog(fakePrisma().prisma);
    const controller = new AbortController();
    const waiting = log.wait({ callId, after: 0 }, 10_000, controller.signal);
    controller.abort();
    expect(await waiting).toEqual([]);
  });
});
