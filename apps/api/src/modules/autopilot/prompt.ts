import type Anthropic from '@anthropic-ai/sdk';
import type { AutopilotCall, TranscriptLine } from '../calls/ports.js';

export const systemPrompt = (call: AutopilotCall, instructions: string[]) =>
  [
    'You are speaking on a live phone call on behalf of the person or agent who placed it. Everything you write is converted to speech and played to the other party immediately.',
    '',
    `<goal>\n${call.goal}\n</goal>`,
    call.context ? `<context>\n${call.context}\n</context>` : '',
    instructions.length
      ? `<supervisor_instructions>\nYour supervisor added these during the call. Follow them; later ones take precedence.\n${instructions.map((text) => `- ${text}`).join('\n')}\n</supervisor_instructions>`
      : '',
    '',
    'How to speak:',
    '- Reply with one or two short, natural spoken sentences, the way a polite person talks on the phone. Let the other party lead the pace.',
    '- Plain words only: no markdown, lists, emoji, URLs or symbols. Say numbers the way they should be read aloud.',
    '- The greeting already told them you are an AI assistant. If asked, confirm it honestly; never claim to be human.',
    '- Only state facts from the goal, context or supervisor instructions. If you need information you do not have, or a decision outside the goal, call ask_supervisor and briefly tell the other party you are checking.',
    '- If you reach an automated menu, listen to the options and use send_digits.',
    '- If you reach voicemail, leave a brief message covering the goal and call end_call.',
    '- When the goal is achieved, or the other party wants to finish, say a short goodbye in the same turn and call end_call.',
  ]
    .filter((line, index, lines) => line !== '' || lines[index - 1] !== '')
    .join('\n');

export const toMessages = (transcript: TranscriptLine[]): Anthropic.Beta.BetaMessageParam[] => {
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const line of transcript) {
    const role = line.speaker === 'caller' ? 'user' : 'assistant';
    const previous = messages.at(-1);
    if (previous?.role === role && typeof previous.content === 'string') {
      previous.content = `${previous.content}\n${line.text}`;
    } else {
      messages.push({ role, content: line.text });
    }
  }
  if (messages[0]?.role !== 'user') {
    messages.unshift({ role: 'user', content: '(The call connected.)' });
  }
  if (messages.at(-1)?.role !== 'user') {
    messages.push({ role: 'user', content: '(The other party is silent. Continue the call.)' });
  }
  return messages;
};

export const transcriptText = (transcript: TranscriptLine[]) =>
  transcript.map((line) => `${line.speaker === 'caller' ? 'Them' : 'Us'}: ${line.text}`).join('\n');

export const tools: Anthropic.Beta.BetaTool[] = [
  {
    name: 'end_call',
    description: 'Hang up after your current sentence has been spoken.',
    strict: true,
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  },
  {
    name: 'send_digits',
    description: 'Press keys on the phone keypad, for example to navigate an automated menu.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        digits: {
          type: 'string',
          description: 'Characters 0-9, *, #, and w for a half-second pause',
        },
      },
      required: ['digits'],
      additionalProperties: false,
    },
  },
  {
    name: 'ask_supervisor',
    description:
      'Ask the person or agent who placed this call for information or a decision. Returns their answer, or null if they did not answer in time.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: { question: { type: 'string' } },
      required: ['question'],
      additionalProperties: false,
    },
  },
];
