import { Logger, Module, UseGuards, type DynamicModule } from '@nestjs/common';
import { McpModule } from '@nestjs/mcp';
import { env } from '../../config/env.js';
import { CallsModule } from '../calls/calls.module.js';
import { CallTools, instructions } from './call-tools.js';
import { McpTokenGuard } from './mcp-token.guard.js';

@Module({})
export class McpServerModule {
  static register(): DynamicModule {
    if (!env.MCP_TOKEN) {
      new Logger(McpServerModule.name).warn(
        'The MCP HTTP endpoint is disabled: set MCP_TOKEN (16+ characters). stdio still works',
      );
    }
    return {
      module: McpServerModule,
      imports: [
        CallsModule,
        McpModule.forRoot({
          name: 'twilio-mcp',
          version: '0.2.0',
          title: 'Phone calls',
          instructions,
          include: [McpServerModule],
          path: env.MCP_TOKEN ? 'mcp' : false,
          decorators: [UseGuards(McpTokenGuard)],
        }),
      ],
      providers: [CallTools],
    };
  }
}
