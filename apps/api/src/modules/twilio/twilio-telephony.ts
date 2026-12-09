import twilio from 'twilio';
import type { PlaceCallRequest, TelephonyProvider } from '../calls/ports.js';
import { webhookUrl, type TwilioConfig } from './twilio.config.js';

export class TwilioTelephony implements TelephonyProvider {
  private readonly client: ReturnType<typeof twilio>;

  constructor(private readonly config: TwilioConfig) {
    this.client = twilio(config.accountSid, config.authToken);
  }

  get from() {
    return this.config.from;
  }

  async placeCall({ callId, to, timeLimitSeconds }: PlaceCallRequest) {
    const call = await this.client.calls.create({
      to,
      from: this.config.from,
      url: webhookUrl(this.config, `voice/${callId}`),
      method: 'POST',
      statusCallback: webhookUrl(this.config, `status/${callId}`),
      statusCallbackMethod: 'POST',
      statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
      timeLimit: timeLimitSeconds,
    });
    return { providerCallId: call.sid };
  }

  async getStatus(providerCallId: string) {
    return (await this.client.calls(providerCallId).fetch()).status;
  }

  async hangup(providerCallId: string) {
    await this.client.calls(providerCallId).update({ status: 'completed' });
  }
}
