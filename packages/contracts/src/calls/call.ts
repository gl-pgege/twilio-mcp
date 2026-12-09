import { z } from 'zod';

export const PhoneNumberSchema = z
  .string()
  .regex(/^\+[1-9]\d{6,14}$/, 'Phone numbers must be in E.164 format, for example +14165550123');

export const CallStatusSchema = z.enum([
  'queued',
  'initiated',
  'ringing',
  'in-progress',
  'completed',
  'busy',
  'no-answer',
  'failed',
  'canceled',
]);

export const terminalCallStatuses = [
  'completed',
  'busy',
  'no-answer',
  'failed',
  'canceled',
] as const;

export const isTerminalStatus = (status: CallStatus) =>
  (terminalCallStatuses as readonly string[]).includes(status);

export const ResponderModeSchema = z.enum(['agent', 'autopilot']);

export const AgentFallbackSchema = z.enum(['autopilot', 'filler']);

export const CallSchema = z.object({
  id: z.uuid(),
  to: PhoneNumberSchema,
  from: z.string(),
  goal: z.string(),
  context: z.string(),
  responder: ResponderModeSchema,
  fallback: AgentFallbackSchema,
  status: CallStatusSchema,
  summary: z.string().nullable(),
  createdAt: z.iso.datetime(),
  answeredAt: z.iso.datetime().nullable(),
  endedAt: z.iso.datetime().nullable(),
});

export type PhoneNumber = z.infer<typeof PhoneNumberSchema>;
export type CallStatus = z.infer<typeof CallStatusSchema>;
export type ResponderMode = z.infer<typeof ResponderModeSchema>;
export type AgentFallback = z.infer<typeof AgentFallbackSchema>;
export type Call = z.infer<typeof CallSchema>;

export const TranscriptEntrySchema = z.object({
  speaker: z.enum(['caller', 'agent', 'autopilot']),
  text: z.string(),
  at: z.iso.datetime(),
});

export const CallDetailSchema = CallSchema.extend({
  live: z.boolean(),
  transcript: z.array(TranscriptEntrySchema),
  cursor: z.number().int(),
});

export type TranscriptEntry = z.infer<typeof TranscriptEntrySchema>;
export type CallDetail = z.infer<typeof CallDetailSchema>;
