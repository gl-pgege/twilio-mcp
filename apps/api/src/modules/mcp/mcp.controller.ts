import { Controller, Delete, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { CallsService } from '../calls/calls.service.js';
import { createCallServer } from './call-tools.js';
import { McpTokenGuard } from './mcp-token.guard.js';

const methodNotAllowed = {
  jsonrpc: '2.0',
  error: { code: -32000, message: 'Method not allowed: this server is stateless, use POST' },
  id: null,
};

@Controller('mcp')
@UseGuards(McpTokenGuard)
export class McpController {
  constructor(private readonly calls: CallsService) {}

  @Post()
  async handle(@Req() request: Request, @Res() response: Response) {
    const server = createCallServer(this.calls);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    response.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(request, response, request.body);
  }

  @Get()
  @HttpCode(405)
  get() {
    return methodNotAllowed;
  }

  @Delete()
  @HttpCode(405)
  remove() {
    return methodNotAllowed;
  }
}
