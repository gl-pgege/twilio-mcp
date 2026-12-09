import { Body, Controller, Header, HttpCode, Inject, Param, Post, UseGuards } from '@nestjs/common';
import twilio from 'twilio';
import { z } from 'zod';
import { CallsService } from '../calls/calls.service.js';
import { env } from '../../config/env.js';
import { TwilioSignatureGuard } from './twilio-signature.guard.js';
import { relayUrl, TWILIO_CONFIG, type TwilioConfig } from './twilio.config.js';

const IdSchema = z.uuid();
const StatusSchema = z.object({ CallStatus: z.string() }).loose();

@Controller('twilio')
@UseGuards(TwilioSignatureGuard)
export class TwilioController {
  constructor(
    private readonly calls: CallsService,
    @Inject(TWILIO_CONFIG) private readonly config: TwilioConfig,
  ) {}

  @Post('voice/:callId')
  @HttpCode(200)
  @Header('Content-Type', 'text/xml')
  async voice(@Param('callId', { schema: IdSchema }) callId: string) {
    const response = new twilio.twiml.VoiceResponse();
    if (!(await this.calls.isOpen(callId))) {
      response.hangup();
      return response.toString();
    }
    const settings = await this.calls.connectSettings(callId);
    response.connect().conversationRelay({
      url: relayUrl(this.config, callId),
      welcomeGreeting: settings.greeting || undefined,
      language: settings.language,
      voice: settings.voice,
      ttsProvider: env.TTS_PROVIDER,
      interruptible: 'any',
      dtmfDetection: true,
      turnDetection: true,
      turnMinSilence: String(env.TURN_MIN_SILENCE_MS),
      partialPrompts: true,
      includeInPrompt: 'turn-state',
      ignorebackchannel: 'true',
      echoPromptFiltering: true,
      applicationReconnect: true,
    });
    return response.toString();
  }

  @Post('status/:callId')
  @HttpCode(204)
  async status(
    @Param('callId', { schema: IdSchema }) callId: string,
    @Body({ schema: StatusSchema }) body: z.infer<typeof StatusSchema>,
  ) {
    await this.calls.onProviderStatus(callId, body.CallStatus);
  }
}
