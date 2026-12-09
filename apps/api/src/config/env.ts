import { z } from 'zod';

const list = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

const flag = z
  .enum(['true', 'false'])
  .default('true')
  .transform((value) => value === 'true');

const EnvSchema = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  ENABLED_MODULES: z.string().default('all'),

  PUBLIC_URL: z.url().optional(),
  MCP_TOKEN: z.string().min(16).optional(),

  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional(),
  TWILIO_VALIDATE_SIGNATURES: flag,
  TTS_PROVIDER: z.enum(['ElevenLabs', 'Google', 'Amazon']).optional(),
  DEFAULT_VOICE: z.string().optional(),
  DEFAULT_LANGUAGE: z.string().default('en-US'),

  ANTHROPIC_API_KEY: z.string().optional(),
  AUTOPILOT_MODEL: z.string().default('claude-opus-5-5'),
  AUTOPILOT_EFFORT: z.enum(['low', 'medium', 'high']).default('low'),

  ALLOWED_DESTINATIONS: list,
  MAX_CONCURRENT_CALLS: z.coerce.number().int().min(1).default(3),
  MAX_CALL_SECONDS: z.coerce.number().int().min(30).default(600),
  AI_DISCLOSURE: z.string().default('Hi, this is an AI assistant calling.'),
  FILLER_DELAY_MS: z.coerce.number().int().min(0).default(1200),
  FILLER_PHRASES: list.default(['Mm-hmm, one moment.', 'Okay, just a second.', 'Let me check.']),
  AGENT_TIMEOUT_MS: z.coerce.number().int().min(1000).default(8000),
  SUPERVISOR_WAIT_MS: z.coerce.number().int().min(0).default(10000),
  TURN_MIN_SILENCE_MS: z.coerce.number().int().min(100).max(2000).default(500),
  RECONNECT_GRACE_MS: z.coerce.number().int().min(1000).default(30000),
});

export type Env = z.infer<typeof EnvSchema>;

export const env = EnvSchema.parse(process.env);
