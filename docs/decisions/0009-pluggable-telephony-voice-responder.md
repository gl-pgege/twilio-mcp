# 0009: Pluggable telephony, voice session and responder

`CallsService` owns call logic and depends only on the interfaces in `modules/calls/ports.ts`:

- `TelephonyProvider` dials and hangs up. `TwilioTelephony` implements it.
- `VoiceSession` speaks text and digits and ends the session. `RelaySession` implements it over the Twilio ConversationRelay WebSocket.
- `AutopilotDriver` holds the conversation and summarizes calls. `ClaudeAutopilot` implements it with streaming Claude and three tools: `end_call`, `send_digits`, `ask_supervisor`.

Provider modules register their implementation with `CallsService` at startup (`registerTelephony`, `registerAutopilot`) instead of `CallsService` injecting them. This avoids circular module imports. A module also disables itself, with a warning, when its configuration is missing. To add Telnyx, Vonage or a Media Streams pipeline with our own STT/TTS, write another module that registers its own implementation. Each call switches between the `agent` and `autopilot` responders at runtime.

ConversationRelay was chosen over raw Media Streams because it handles speech recognition, synthesis, turn detection and barge-in, so the server only deals with text.

## Update: MCP through @nestjs/mcp

The MCP endpoint now uses the official Nest module `@nestjs/mcp`, built on MCP TypeScript SDK v2 (`@modelcontextprotocol/server`). It replaces a hand-written controller on SDK v1.

- **Tools:** the tools are methods of `CallTools`, marked with `@Tool` and zod schemas from `@twilio-mcp/contracts`.
- **Errors and auth:** Nest exceptions become tool errors the agent can read. The bearer-token guard is attached to the module's HTTP controller.
- **stdio:** the same tools are served over stdio from `dist/stdio.js`. That process also starts the HTTP server Twilio needs, and logs only to stderr.
- **HTTP:** the HTTP endpoint is served only when `MCP_TOKEN` is set.
- **Tests:** `connectMcpClient` exercises the tools in memory.
