import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type {
  AutopilotCall,
  AutopilotContext,
  AutopilotDriver,
  AutopilotSession,
  TranscriptLine,
} from '../calls/ports.js';
import { systemPrompt, toMessages, tools, transcriptText } from './prompt.js';

export interface ClaudeAutopilotOptions {
  model: string;
  effort: 'low' | 'medium' | 'high';
}

const MAX_STEPS = 4;
const DigitsInput = z.object({
  digits: z
    .string()
    .regex(/^[0-9*#w]+$/)
    .max(64),
});
const QuestionInput = z.object({ question: z.string().min(1) });

const fallbackParams = (model: string) =>
  model.startsWith('claude-haiku')
    ? {}
    : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };

export class ClaudeAutopilot implements AutopilotDriver {
  constructor(
    private readonly client: Anthropic,
    private readonly options: ClaudeAutopilotOptions,
  ) {}

  start(context: AutopilotContext): AutopilotSession {
    return new ClaudeAutopilotSession(this.client, this.options, context);
  }

  async summarize(call: AutopilotCall, transcript: TranscriptLine[]) {
    const message = await this.client.beta.messages.create({
      model: this.options.model,
      max_tokens: 2_000,
      output_config: { effort: 'low' },
      ...fallbackParams(this.options.model),
      system:
        'Summarize a phone call for the agent that placed it. In three sentences or fewer, say whether the goal was achieved, what was agreed or learned (with exact names, numbers, dates and times), and any follow-up needed.',
      messages: [
        {
          role: 'user',
          content: `<goal>\n${call.goal}\n</goal>\n<transcript>\n${transcriptText(transcript)}\n</transcript>`,
        },
      ],
    });
    if (message.stop_reason === 'refusal') return null;
    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim();
    return text || null;
  }
}

class ClaudeAutopilotSession implements AutopilotSession {
  private controller?: AbortController;

  constructor(
    private readonly client: Anthropic,
    private readonly options: ClaudeAutopilotOptions,
    private readonly context: AutopilotContext,
  ) {}

  abort() {
    this.controller?.abort();
    this.controller = undefined;
  }

  async respond() {
    this.abort();
    const controller = new AbortController();
    this.controller = controller;
    const messages = toMessages(this.context.transcript());

    for (let step = 0; step < MAX_STEPS && !controller.signal.aborted; step += 1) {
      const { message } = await this.turn(messages, controller.signal);
      if (!message || controller.signal.aborted) return;
      if (message.stop_reason !== 'tool_use') return;

      const toolUses = message.content.filter(
        (block): block is Anthropic.Beta.BetaToolUseBlock => block.type === 'tool_use',
      );
      messages.push({ role: 'assistant', content: message.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      let ended = false;
      for (const toolUse of toolUses) {
        const result = await this.runTool(toolUse);
        ended ||= toolUse.name === 'end_call';
        results.push({ type: 'tool_result', tool_use_id: toolUse.id, ...result });
      }
      if (ended) return;
      messages.push({ role: 'user', content: results });
    }
  }

  private async turn(messages: Anthropic.Beta.BetaMessageParam[], signal: AbortSignal) {
    const context = this.context;
    let spoken = '';
    const stream = this.client.beta.messages.stream(
      {
        model: this.options.model,
        max_tokens: 4_000,
        output_config: { effort: this.options.effort },
        ...fallbackParams(this.options.model),
        system: systemPrompt(context.call, context.instructions()),
        tools,
        messages,
      },
      { signal },
    );
    stream.on('text', (delta) => {
      if (signal.aborted) return;
      spoken += delta;
      context.speak(delta, false);
    });
    const finish = () => {
      const text = spoken.trim();
      if (!text) return '';
      if (!signal.aborted) context.speak('', true);
      context.said(signal.aborted ? `${text}…` : text);
      return text;
    };
    try {
      const message = await stream.finalMessage();
      return { message, spoken: finish() };
    } catch (error) {
      if (signal.aborted) return { message: null, spoken: finish() };
      throw error;
    }
  }

  private async runTool(
    toolUse: Anthropic.Beta.BetaToolUseBlock,
  ): Promise<{ content: string; is_error?: boolean }> {
    if (toolUse.name === 'end_call') {
      this.context.endCall();
      return { content: 'Hanging up.' };
    }
    if (toolUse.name === 'send_digits') {
      const parsed = DigitsInput.safeParse(toolUse.input);
      if (!parsed.success) return { content: 'Invalid digits.', is_error: true };
      this.context.sendDigits(parsed.data.digits);
      return { content: `Sent ${parsed.data.digits}.` };
    }
    if (toolUse.name === 'ask_supervisor') {
      const parsed = QuestionInput.safeParse(toolUse.input);
      if (!parsed.success) return { content: 'A question is required.', is_error: true };
      const answer = await this.context.askSupervisor(parsed.data.question);
      return {
        content:
          answer ??
          'No answer from the supervisor yet. Do not guess: tell the other party you will follow up, or continue without it.',
      };
    }
    return { content: `Unknown tool ${toolUse.name}.`, is_error: true };
  }
}
