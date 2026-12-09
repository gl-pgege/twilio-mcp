# 0008: Calls as event streams with long-poll

Phone calls run in real time, while MCP tool calls are request/response. Each call is an append-only stream of `CallEvent` rows. Their global `seq` is the cursor. `place_call` returns at once, and agents call `wait_for_events(after)`, which returns as soon as a matching event is written or when `timeout_ms` (25 s max, below typical client tool timeouts) runs out. With `call_id: "*"` the same cursor follows every call. Waiting runs on an in-process listener set: `CallEventLog.wait` subscribes before it queries, so no event is missed. Appends are serialized, so cursors are written in order. When the agent is slow, fillers and the autopilot fallback cover the gap, so callers do not hear silence while the agent thinks.

We did not use MCP server push (resource subscriptions or notifications), because client support is inconsistent. Long-poll works with every client.

Limits: the WebSocket, the waiters and the per-call runtime state live in one process. Running several instances needs sticky routing by call, plus Postgres LISTEN/NOTIFY or Redis for events. In-flight calls are marked failed on restart.

## Update: surviving restarts

Live call state is now rebuilt from stored data, not lost on restart:

- The transcript, supervisor instructions and responder mode are rebuilt from the `Call` row and its events (`call-runtime.ts`).
- Instructions passed to `set_responder` are now stored as `supervisor.instruction` events.
- ConversationRelay runs with `applicationReconnect`. When the server restarts, it closes voice sockets with code 1012, and Twilio reconnects with `connectionType: "reconnect"`, then replays the events it buffered. The server rebuilds the call and continues; if the caller was waiting for a reply, that turn resumes.

On startup the server looks at every open call:

- If Twilio reports it ended, the server finalizes it.
- Otherwise the call is checked again after `RECONNECT_GRACE_MS`.

Every 5 s, each server process records a `heartbeatAt` on the calls it is serving. A call is closed as orphaned only when it has no voice connection and no process has updated its heartbeat within the grace period. This stops a second process (for example a stdio instance) from hanging up calls that another process is serving.

Still single-server: a call is served by the process that holds its voice WebSocket. A tool call that reaches another process rebuilds the call there, but cannot speak on it.
