import { RelaySession, type RelayHandler } from './relay-session.js';

const setup = () => {
  const sent: unknown[] = [];
  const handler: RelayHandler = {
    connected: vi.fn(async () => undefined),
    speechStarted: vi.fn(async () => undefined),
    speech: vi.fn(async () => undefined),
    interrupted: vi.fn(async () => undefined),
    digit: vi.fn(async () => undefined),
    failed: vi.fn(async () => undefined),
  };
  const session = new RelaySession({ send: (data) => sent.push(JSON.parse(data)) }, handler);
  return { session, handler, sent };
};

describe('RelaySession', () => {
  it('routes ConversationRelay messages to the handler', async () => {
    const { session, handler } = setup();
    await session.receive(JSON.stringify({ type: 'setup', callSid: 'CA1' }));
    await session.receive(JSON.stringify({ type: 'prompt', voicePrompt: ' Hello ', last: true }));
    await session.receive(JSON.stringify({ type: 'interrupt', utteranceUntilInterrupt: 'Hi, I' }));
    await session.receive(JSON.stringify({ type: 'dtmf', digit: '5' }));
    await session.receive(JSON.stringify({ type: 'error', description: 'boom' }));
    expect(handler.connected).toHaveBeenCalledWith(session, false);
    expect(handler.speech).toHaveBeenCalledWith('Hello');
    expect(handler.interrupted).toHaveBeenCalledWith('Hi, I');
    expect(handler.digit).toHaveBeenCalledWith('5');
    expect(handler.failed).toHaveBeenCalledWith('boom');
  });

  it('reports turn starts and reconnects', async () => {
    const { session, handler } = setup();
    await session.receive(JSON.stringify({ type: 'setup', connectionType: 'reconnect' }));
    await session.receive(
      JSON.stringify({ type: 'prompt', voicePrompt: '', last: false, turnState: 'start' }),
    );
    expect(handler.connected).toHaveBeenCalledWith(session, true);
    expect(handler.speechStarted).toHaveBeenCalledTimes(1);
    expect(handler.speech).not.toHaveBeenCalled();
  });

  it('ignores partial prompts, empty prompts and invalid JSON', async () => {
    const { session, handler } = setup();
    await session.receive(JSON.stringify({ type: 'prompt', voicePrompt: 'Hel', last: false }));
    await session.receive(JSON.stringify({ type: 'prompt', voicePrompt: '  ', last: true }));
    await session.receive('not json');
    expect(handler.speech).not.toHaveBeenCalled();
  });

  it('sends text, digits and end in the relay format', () => {
    const { session, sent } = setup();
    session.speak('Hi', false);
    session.speak('', true);
    session.sendDigits('1w2');
    session.end();
    expect(sent).toEqual([
      { type: 'text', token: 'Hi', last: false },
      { type: 'text', token: '', last: true },
      { type: 'sendDigits', digits: '1w2' },
      { type: 'end' },
    ]);
  });
});
