import { Logger, Module, type DynamicModule } from '@nestjs/common';
import { env } from '../../config/env.js';
import { CallsModule } from '../calls/calls.module.js';
import { McpTokenGuard } from './mcp-token.guard.js';
import { McpController } from './mcp.controller.js';

@Module({})
export class McpModule {
  static register(): DynamicModule {
    if (!env.MCP_TOKEN) {
      new Logger(McpModule.name).warn('MCP endpoint is disabled: set MCP_TOKEN (16+ characters)');
      return { module: McpModule };
    }
    return {
      module: McpModule,
      imports: [CallsModule],
      controllers: [McpController],
      providers: [McpTokenGuard],
    };
  }
}
