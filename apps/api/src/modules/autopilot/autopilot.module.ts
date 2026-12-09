import Anthropic from '@anthropic-ai/sdk';
import { Logger, Module, type DynamicModule } from '@nestjs/common';
import { env } from '../../config/env.js';
import { CallsModule } from '../calls/calls.module.js';
import { CallsService } from '../calls/calls.service.js';
import { ClaudeAutopilot } from './claude-autopilot.js';

@Module({})
export class AutopilotModule {
  static register(): DynamicModule {
    if (!env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
      new Logger(AutopilotModule.name).warn('Autopilot is disabled: set ANTHROPIC_API_KEY');
      return { module: AutopilotModule };
    }
    return {
      module: AutopilotModule,
      imports: [CallsModule],
      providers: [
        {
          provide: ClaudeAutopilot,
          inject: [CallsService],
          useFactory: (calls: CallsService) => {
            const autopilot = new ClaudeAutopilot(new Anthropic(), {
              model: env.AUTOPILOT_MODEL,
              effort: env.AUTOPILOT_EFFORT,
            });
            calls.registerAutopilot(autopilot);
            return autopilot;
          },
        },
      ],
    };
  }
}
