import { PlaceCallSchema, SendDigitsSchema, WaitForEventsSchema } from './tools.js';

describe('call tool schemas', () => {
  it('requires E.164 numbers and applies defaults', () => {
    expect(PlaceCallSchema.safeParse({ to: '416-555-0123', goal: 'x' }).success).toBe(false);
    expect(PlaceCallSchema.parse({ to: '+14165550123', goal: 'Book a table' })).toMatchObject({
      responder: 'agent',
      fallback: 'autopilot',
      context: '',
    });
  });

  it('caps long-poll timeouts', () => {
    expect(WaitForEventsSchema.safeParse({ call_id: '*', timeout_ms: 60_000 }).success).toBe(false);
    expect(WaitForEventsSchema.parse({ call_id: '*' }).timeout_ms).toBe(20_000);
  });

  it('only accepts dialable digits', () => {
    expect(
      SendDigitsSchema.safeParse({ call_id: crypto.randomUUID(), digits: '1w2#' }).success,
    ).toBe(true);
    expect(
      SendDigitsSchema.safeParse({ call_id: crypto.randomUUID(), digits: '1;rm' }).success,
    ).toBe(false);
  });
});
