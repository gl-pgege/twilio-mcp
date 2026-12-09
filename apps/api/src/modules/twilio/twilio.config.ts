import { env } from '../../config/env.js';

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  from: string;
  publicUrl: string;
  validateSignatures: boolean;
}

export const TWILIO_CONFIG = Symbol('TWILIO_CONFIG');

export const readTwilioConfig = (): TwilioConfig | null => {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER, PUBLIC_URL } = env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM_NUMBER || !PUBLIC_URL) return null;
  return {
    accountSid: TWILIO_ACCOUNT_SID,
    authToken: TWILIO_AUTH_TOKEN,
    from: TWILIO_FROM_NUMBER,
    publicUrl: PUBLIC_URL.replace(/\/$/, ''),
    validateSignatures: env.TWILIO_VALIDATE_SIGNATURES,
  };
};

export const webhookUrl = (config: TwilioConfig, path: string) =>
  `${config.publicUrl}/api/twilio/${path}`;

export const relayUrl = (config: TwilioConfig, callId: string) =>
  webhookUrl(config, `relay/${callId}`).replace(/^http/, 'ws');
