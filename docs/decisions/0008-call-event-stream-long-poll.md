# 0008: Calls as event streams with long-poll

Phone calls run in real time, while MCP tool calls are request/response. Each call is an append-only stream of `CallEvent` rows. Their global `seq` is the cursor. `place_call` returns at once, and agents call `wait_for_events(after)`, which returns as soon as a matching event is written or when `timeout_ms` (25 s max, below typical client tool timeouts) runs out. With `call_id: "*"` the same cursor follows every call. Waiting runs on an in-process listener set: `CallEventLog.wait` subscribes before it queries, so no event is missed. Appends are serialized, so cursors are written in order. When the agent is slow, fillers and the autopilot fallback cover the gap, so callers do not hear silence while the agent thinks.

We did not use MCP server push (resource subscriptions or notifications), because client support is inconsistent. Long-poll works with every client.

Limits: the WebSocket, the waiters and the per-call runtime state live in one process. Running several instances needs sticky routing by call, plus Postgres LISTEN/NOTIFY or Redis for events. In-flight calls are marked failed on restart.
