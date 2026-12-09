import { systemPrompt, toMessages } from './prompt.js';

describe('autopilot prompt', () => {
  it('starts and ends the conversation with a user turn and merges same-speaker lines', () => {
    expect(
      toMessages([
        { speaker: 'assistant', text: 'Hi, this is an AI assistant.' },
        { speaker: 'caller', text: 'Hello?' },
        { speaker: 'caller', text: 'Who is this?' },
        { speaker: 'assistant', text: 'I am calling about a booking.' },
      ]),
    ).toEqual([
      { role: 'user', content: '(The call connected.)' },
      { role: 'assistant', content: 'Hi, this is an AI assistant.' },
      { role: 'user', content: 'Hello?\nWho is this?' },
      { role: 'assistant', content: 'I am calling about a booking.' },
      { role: 'user', content: '(The other party is silent. Continue the call.)' },
    ]);
  });

  it('includes goal, context and supervisor instructions', () => {
    const prompt = systemPrompt(
      { to: '+14165550123', goal: 'Book a table', context: 'Party of 4' },
      ['Prefer 7pm'],
    );
    expect(prompt).toContain('<goal>\nBook a table\n</goal>');
    expect(prompt).toContain('Party of 4');
    expect(prompt).toContain('- Prefer 7pm');
  });
});
