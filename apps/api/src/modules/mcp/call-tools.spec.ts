import { ConflictException, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { McpModule } from '@nestjs/mcp';
import { connectMcpClient } from '@nestjs/mcp/testing';
import { CallsService } from '../calls/calls.service.js';
import { CallTools } from './call-tools.js';

vi.mock('../../config/env.js', () => ({ env: {} }));

const callId = '5b0a8f0e-6c1f-4b5e-9d3a-2f6d7a1c9e11';

const setup = async () => {
  const calls = {
    say: vi.fn(async () => ({ queued: false, held: false })),
    waitForEvents: vi.fn(async (_input: unknown, signal: AbortSignal) => ({
      events: [],
      cursor: 4,
      aborted: signal.aborted,
    })),
    hangup: vi.fn(async () => {
      throw new ConflictException('The call is ending');
    }),
  };

  @Module({ providers: [CallTools, { provide: CallsService, useValue: calls }] })
  class ToolsModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [
      ToolsModule,
      McpModule.forRoot({ name: 'test', version: '0.0.0', include: [ToolsModule] }),
    ],
  }).compile();
  const app = await moduleRef.createNestApplication().init();
  const client = await connectMcpClient(app);
  return { calls, client, app };
};

const textOf = (result: { content?: unknown }) =>
  JSON.parse((result.content as { text: string }[])[0].text) as unknown;

describe('MCP call tools', () => {
  it('lists every call tool', async () => {
    const { client, app } = await setup();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'get_call',
      'hangup',
      'list_calls',
      'place_call',
      'say',
      'send_digits',
      'send_instruction',
      'set_responder',
      'wait_for_events',
    ]);
    await client.close();
    await app.close();
  });

  it('validates input, applies defaults and passes the abort signal', async () => {
    const { client, calls, app } = await setup();
    await client.callTool({ name: 'say', arguments: { call_id: callId, text: 'Hello' } });
    expect(calls.say).toHaveBeenCalledWith(callId, 'Hello', false);

    const waited = await client.callTool({ name: 'wait_for_events', arguments: { call_id: '*' } });
    expect(textOf(waited)).toMatchObject({ cursor: 4, aborted: false });
    expect(calls.waitForEvents.mock.calls[0][0]).toMatchObject({
      call_id: '*',
      timeout_ms: 20_000,
    });

    const invalid = await client.callTool({
      name: 'say',
      arguments: { call_id: 'nope', text: '' },
    });
    expect(invalid.isError).toBe(true);
    await client.close();
    await app.close();
  });

  it('returns service errors as tool errors the agent can read', async () => {
    const { client, app } = await setup();
    const result = await client.callTool({ name: 'hangup', arguments: { call_id: callId } });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain('The call is ending');
    await client.close();
    await app.close();
  });
});
