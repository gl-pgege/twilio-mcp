import { AutopilotModule } from './autopilot/autopilot.module.js';
import { CallsModule } from './calls/calls.module.js';
import { HealthModule } from './health/health.module.js';
import { McpServerModule } from './mcp/mcp-server.module.js';
import { TwilioModule } from './twilio/twilio.module.js';

export const featureModules = {
  health: HealthModule,
  calls: CallsModule,
  twilio: TwilioModule.register(),
  autopilot: AutopilotModule.register(),
  mcp: McpServerModule.register(),
};

export type FeatureName = keyof typeof featureModules;
