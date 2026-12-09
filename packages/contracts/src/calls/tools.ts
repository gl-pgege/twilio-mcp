import { z } from 'zod';
import { AgentFallbackSchema, PhoneNumberSchema, ResponderModeSchema } from './call.js';

export const MAX_WAIT_MS = 25_000;

const callId = z.uuid().describe('The call_id returned by place_call');

export const PlaceCallSchema = z.object({
  to: PhoneNumberSchema.describe('Destination number in E.164 format'),
  goal: z
    .string()
    .min(1)
    .max(2_000)
    .describe('What the call should achieve, written for whoever is speaking on our side'),
  context: z
    .string()
    .max(20_000)
    .default('')
    .describe('Facts the speaker may need: names, account numbers, constraints, preferences'),
  opening_line: z
    .string()
    .max(500)
    .optional()
    .describe('First sentence spoken when the call is answered, after the AI disclosure'),
  responder: ResponderModeSchema.default('agent').describe(
    'agent: you reply to each caller.utterance with say. autopilot: the server holds the conversation and you watch or step in',
  ),
  fallback: AgentFallbackSchema.default('autopilot').describe(
    'In agent mode, what happens when you do not reply in time: autopilot takes over, or the server keeps saying short fillers',
  ),
  voice: z.string().max(100).optional().describe('Text-to-speech voice id'),
  language: z.string().max(20).optional().describe('BCP-47 language, default en-US'),
});

export const WaitForEventsSchema = z.object({
  call_id: z.union([callId, z.literal('*')]).describe('A call_id, or * for every call'),
  after: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'Cursor from the previous response. Omit to get a call from the start, or with * to get only new events',
    ),
  timeout_ms: z
    .number()
    .int()
    .min(0)
    .max(MAX_WAIT_MS)
    .default(20_000)
    .describe('How long to wait for a new event. 0 returns immediately'),
});

export const SaySchema = z.object({
  call_id: callId,
  text: z.string().min(1).max(2_000).describe('What to say, as natural spoken sentences'),
  end_call_after: z.boolean().default(false).describe('Hang up once this has been spoken'),
});

export const SendDigitsSchema = z.object({
  call_id: callId,
  digits: z
    .string()
    .regex(/^[0-9*#w]+$/, 'Digits may contain 0-9, *, # and w (half-second pause)')
    .max(64),
});

export const SetResponderSchema = z.object({
  call_id: callId,
  mode: ResponderModeSchema,
  instructions: z
    .string()
    .max(4_000)
    .optional()
    .describe('Extra guidance for the autopilot when handing the call over'),
});

export const SendInstructionSchema = z.object({
  call_id: callId,
  text: z
    .string()
    .min(1)
    .max(4_000)
    .describe('Private guidance for the autopilot. Also answers an autopilot.question'),
});

export const CallIdSchema = z.object({ call_id: callId });

export const ListCallsSchema = z.object({
  status: z.enum(['active', 'ended', 'all']).default('all'),
  limit: z.number().int().min(1).max(100).default(20),
});

export const ListCallsQuerySchema = ListCallsSchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PlaceCall = z.infer<typeof PlaceCallSchema>;
export type WaitForEvents = z.infer<typeof WaitForEventsSchema>;
export type Say = z.infer<typeof SaySchema>;
export type SendDigits = z.infer<typeof SendDigitsSchema>;
export type SetResponder = z.infer<typeof SetResponderSchema>;
export type SendInstruction = z.infer<typeof SendInstructionSchema>;
export type ListCalls = z.infer<typeof ListCallsSchema>;
