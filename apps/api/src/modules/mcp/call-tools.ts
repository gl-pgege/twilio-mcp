import { Inject, Injectable } from '@nestjs/common';
import { Tool, type McpContext } from '@nestjs/mcp';
import {
  CallIdSchema,
  ListCallsSchema,
  PlaceCallSchema,
  SaySchema,
  SendDigitsSchema,
  SendInstructionSchema,
  SetResponderSchema,
  WaitForEventsSchema,
  type ListCalls,
  type PlaceCall,
  type Say,
  type SendDigits,
  type SendInstruction,
  type SetResponder,
  type WaitForEvents,
} from '@twilio-mcp/contracts';
import { CallsService } from '../calls/calls.service.js';

type CallId = { call_id: string };

export const instructions = `Place outbound phone calls and hold conversations.

Workflow:
1. place_call returns a call_id immediately. The call rings in the background.
2. Loop on wait_for_events with the cursor from the previous response. It returns as soon as something happens (or after timeout_ms with no events).
3. In agent mode, answer each caller.utterance quickly with say. Keep replies to one or two spoken sentences. If you are slow, the server plays a filler, and after a while either keeps filling or hands the call to autopilot (responder.changed), depending on the call's fallback.
4. If the caller is still talking when you call say, your words are held until they finish (say returns held: true).
5. In autopilot mode the server talks for you. Watch the events, answer autopilot.question with send_instruction, or take over with set_responder mode=agent.
6. Stop when you receive call.ended. It carries the final status and a summary. get_call returns the full transcript and the latest cursor, which is how to resume after losing track.

Several calls can run at once. Use call_id "*" to wait on all of them.`;

@Injectable()
export class CallTools {
  constructor(@Inject(CallsService) private readonly calls: CallsService) {}

  @Tool({
    name: 'place_call',
    title: 'Place a phone call',
    description:
      'Start an outbound call. Returns the call (id, status) immediately; follow it with wait_for_events.',
    inputSchema: PlaceCallSchema,
  })
  placeCall(input: PlaceCall) {
    return this.calls.placeCall(input);
  }

  @Tool({
    name: 'wait_for_events',
    title: 'Wait for call events',
    description:
      'Long-poll for new events on a call (or "*" for all calls). Returns { events, cursor, status }. Pass cursor back as after.',
    inputSchema: WaitForEventsSchema,
    annotations: { readOnlyHint: true },
  })
  waitForEvents(input: WaitForEvents, context: McpContext) {
    return this.calls.waitForEvents(input, context.signal);
  }

  @Tool({
    name: 'say',
    title: 'Say something on the call',
    description: 'Speak to the other party. Use natural spoken sentences, no markdown.',
    inputSchema: SaySchema,
  })
  say({ call_id, text, end_call_after }: Say) {
    return this.calls.say(call_id, text, end_call_after);
  }

  @Tool({
    name: 'send_digits',
    title: 'Press phone keys',
    description: 'Send DTMF tones, for example to navigate an automated menu.',
    inputSchema: SendDigitsSchema,
  })
  async sendDigits({ call_id, digits }: SendDigits) {
    await this.calls.sendDigits(call_id, digits);
    return { sent: digits };
  }

  @Tool({
    name: 'set_responder',
    title: 'Switch who is talking',
    description: 'agent: you reply with say. autopilot: the server holds the conversation.',
    inputSchema: SetResponderSchema,
  })
  async setResponder({ call_id, mode, instructions: guidance }: SetResponder) {
    await this.calls.setResponder(call_id, mode, guidance);
    return { mode };
  }

  @Tool({
    name: 'send_instruction',
    title: 'Instruct the autopilot',
    description:
      'Private guidance for the autopilot. Also the way to answer an autopilot.question.',
    inputSchema: SendInstructionSchema,
  })
  async sendInstruction({ call_id, text }: SendInstruction) {
    await this.calls.sendInstruction(call_id, text);
    return { delivered: true };
  }

  @Tool({
    name: 'hangup',
    title: 'Hang up',
    description: 'End the call now.',
    inputSchema: CallIdSchema,
    annotations: { destructiveHint: true },
  })
  hangup({ call_id }: CallId) {
    return this.calls.hangup(call_id);
  }

  @Tool({
    name: 'get_call',
    title: 'Get a call',
    description: 'Status, summary, transcript and latest cursor for a call.',
    inputSchema: CallIdSchema,
    annotations: { readOnlyHint: true },
  })
  getCall({ call_id }: CallId) {
    return this.calls.getCall(call_id);
  }

  @Tool({
    name: 'list_calls',
    title: 'List calls',
    description: 'Recent calls, newest first.',
    inputSchema: ListCallsSchema,
    annotations: { readOnlyHint: true },
  })
  listCalls(input: ListCalls) {
    return this.calls.listCalls(input);
  }
}
