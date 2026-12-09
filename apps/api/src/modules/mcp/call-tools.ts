import { HttpException } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  CallIdSchema,
  ListCallsSchema,
  PlaceCallSchema,
  SaySchema,
  SendDigitsSchema,
  SendInstructionSchema,
  SetResponderSchema,
  WaitForEventsSchema,
} from '@twilio-mcp/contracts';
import type { CallsService } from '../calls/calls.service.js';

const instructions = `Place outbound phone calls and hold conversations.

Workflow:
1. place_call returns a call_id immediately. The call rings in the background.
2. Loop on wait_for_events with the cursor from the previous response. It returns as soon as something happens (or after timeout_ms with no events).
3. In agent mode, answer each caller.utterance quickly with say. Keep replies to one or two spoken sentences. If you are slow, the server plays a filler, and after a while hands the call to autopilot (responder.changed).
4. In autopilot mode the server talks for you. Watch the events, answer autopilot.question with send_instruction, or take over with set_responder mode=agent.
5. Stop when you receive call.ended. It carries the final status and a summary. get_call returns the full transcript.

Several calls can run at once. Use call_id "*" to wait on all of them.`;

const text = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
});

const describeError = (error: unknown) => {
  if (error instanceof HttpException) {
    const response = error.getResponse();
    if (typeof response === 'object' && response && 'message' in response) {
      const message = (response as { message: unknown }).message;
      return Array.isArray(message) ? message.join(', ') : String(message);
    }
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
};

const run = async (action: () => Promise<unknown>) => {
  try {
    return text(await action());
  } catch (error) {
    return { ...text({ error: describeError(error) }), isError: true };
  }
};

export const createCallServer = (calls: CallsService) => {
  const server = new McpServer({ name: 'twilio-mcp', version: '0.1.0' }, { instructions });

  server.registerTool(
    'place_call',
    {
      title: 'Place a phone call',
      description:
        'Start an outbound call. Returns { id, status } immediately; follow it with wait_for_events.',
      inputSchema: PlaceCallSchema,
    },
    (input) => run(() => calls.placeCall(input)),
  );

  server.registerTool(
    'wait_for_events',
    {
      title: 'Wait for call events',
      description:
        'Long-poll for new events on a call (or "*" for all calls). Returns { events, cursor, status }. Pass cursor back as after.',
      inputSchema: WaitForEventsSchema,
      annotations: { readOnlyHint: true },
    },
    (input, extra) => run(() => calls.waitForEvents(input, extra.signal)),
  );

  server.registerTool(
    'say',
    {
      title: 'Say something on the call',
      description: 'Speak to the other party. Use natural spoken sentences, no markdown.',
      inputSchema: SaySchema,
    },
    ({ call_id, text: words, end_call_after }) =>
      run(() => calls.say(call_id, words, end_call_after)),
  );

  server.registerTool(
    'send_digits',
    {
      title: 'Press phone keys',
      description: 'Send DTMF tones, for example to navigate an automated menu.',
      inputSchema: SendDigitsSchema,
    },
    ({ call_id, digits }) =>
      run(() => calls.sendDigits(call_id, digits).then(() => ({ sent: digits }))),
  );

  server.registerTool(
    'set_responder',
    {
      title: 'Switch who is talking',
      description: 'agent: you reply with say. autopilot: the server holds the conversation.',
      inputSchema: SetResponderSchema,
    },
    ({ call_id, mode, instructions: extra }) =>
      run(() => calls.setResponder(call_id, mode, extra).then(() => ({ mode }))),
  );

  server.registerTool(
    'send_instruction',
    {
      title: 'Instruct the autopilot',
      description:
        'Private guidance for the autopilot. Also the way to answer an autopilot.question.',
      inputSchema: SendInstructionSchema,
    },
    ({ call_id, text: guidance }) =>
      run(() => calls.sendInstruction(call_id, guidance).then(() => ({ delivered: true }))),
  );

  server.registerTool(
    'hangup',
    {
      title: 'Hang up',
      description: 'End the call now.',
      inputSchema: CallIdSchema,
      annotations: { destructiveHint: true },
    },
    ({ call_id }) => run(() => calls.hangup(call_id)),
  );

  server.registerTool(
    'get_call',
    {
      title: 'Get a call',
      description: 'Status, summary, transcript and latest cursor for a call.',
      inputSchema: CallIdSchema,
      annotations: { readOnlyHint: true },
    },
    ({ call_id }) => run(() => calls.getCall(call_id)),
  );

  server.registerTool(
    'list_calls',
    {
      title: 'List calls',
      description: 'Recent calls, newest first.',
      inputSchema: ListCallsSchema,
      annotations: { readOnlyHint: true },
    },
    (input) => run(() => calls.listCalls(input)),
  );

  return server;
};
