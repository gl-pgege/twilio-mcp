import { Logger, Module, type DynamicModule } from '@nestjs/common';
import { CallsModule } from '../calls/calls.module.js';
import { CallsService } from '../calls/calls.service.js';
import { RelayServer } from './relay.server.js';
import { TwilioSignatureGuard } from './twilio-signature.guard.js';
import { TwilioTelephony } from './twilio-telephony.js';
import { readTwilioConfig, TWILIO_CONFIG } from './twilio.config.js';
import { TwilioController } from './twilio.controller.js';

@Module({})
export class TwilioModule {
  static register(): DynamicModule {
    const config = readTwilioConfig();
    if (!config) {
      new Logger(TwilioModule.name).warn(
        'Twilio is disabled: set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER and PUBLIC_URL',
      );
      return { module: TwilioModule };
    }
    return {
      module: TwilioModule,
      imports: [CallsModule],
      controllers: [TwilioController],
      providers: [
        { provide: TWILIO_CONFIG, useValue: config },
        TwilioSignatureGuard,
        RelayServer,
        {
          provide: TwilioTelephony,
          inject: [CallsService],
          useFactory: (calls: CallsService) => {
            const telephony = new TwilioTelephony(config);
            calls.registerTelephony(telephony);
            return telephony;
          },
        },
      ],
    };
  }
}
