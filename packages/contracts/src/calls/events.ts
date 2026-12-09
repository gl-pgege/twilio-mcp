import { z } from 'zod';
import { CallStatusSchema, ResponderModeSchema } from './call.js';

const payloads = {
  'call.status': z.object({ status: CallStatusSchema }),
  'caller.utterance': z.object({ text: z.string() }),
  'caller.interrupted': z.object({ heardUntil: z.string() }),
  'caller.dtmf': z.object({ digit: z.string() }),
  'assistant.said': z.object({ text: z.string(), by: ResponderModeSchema }),
  'assistant.filler': z.object({ text: z.string() }),
  'assistant.digits': z.object({ digits: z.string(), by: ResponderModeSchema }),
  'responder.changed': z.object({ mode: ResponderModeSchema, reason: z.string() }),
  'supervisor.instruction': z.object({ text: z.string() }),
  'autopilot.question': z.object({ question: z.string() }),
  'call.reconnected': z.object({}),
  'call.error': z.object({ message: z.string() }),
  'call.ended': z.object({ status: CallStatusSchema, summary: z.string().nullable() }),
} as const;

type Payloads = typeof payloads;

export type CallEventType = keyof Payloads;

export type CallEventData<T extends CallEventType> = z.infer<Payloads[T]>;

export type CallEvent = {
  [T in CallEventType]: {
    seq: number;
    callId: string;
    at: string;
    type: T;
    data: CallEventData<T>;
  };
}[CallEventType];

export type NewCallEvent = {
  [T in CallEventType]: { type: T; data: CallEventData<T> };
}[CallEventType];
