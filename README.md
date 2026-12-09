# Twilio MCP

An MCP server that lets agents place outbound phone calls and hold conversations. Twilio ConversationRelay handles speech-to-text, text-to-speech and barge-in. The agent talks through MCP tools, or hands the call to a Claude "autopilot" that runs inside the server.

## Before you start

> [!IMPORTANT]
> Install these first. **None of them come with macOS**, and `yarn start` fails without the required ones. Run `yarn preflight` at any point: it checks each item and prints the fix for anything missing. `yarn start` runs it automatically.

| Need                         | Why                                                                                            | Install (macOS)                                                                | Check                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------- |
| Node 24                      | Runs the API, web app and tooling (`.nvmrc`)                                                   | `brew install node@24`, or nvm/volta/fnm                                       | `node -v`                                   |
| Yarn                         | Package manager. Yarn 4.12 is vendored in `.yarn/releases`; any `yarn` command hands off to it | `corepack enable` (bundled with Node), or `npm i -g yarn`                      | `yarn -v` shows 4.12.0 inside the repo      |
| Docker                       | Runs Postgres (`infra/docker-compose.yml`, port 5441)                                          | Docker Desktop, OrbStack or Colima                                             | `docker ps`                                 |
| cloudflared (or ngrok)       | Gives Twilio a public HTTPS URL that reaches your machine                                      | `brew install cloudflared` (or `brew install ngrok` plus a free ngrok account) | `cloudflared --version`                     |
| Twilio account               | Places the calls                                                                               | Sign up at twilio.com, then buy a number with Voice capability                 | Console shows an Account SID and Auth Token |
| An MCP client                | The agent that uses the tools, for example Claude Code                                         | `npm i -g @anthropic-ai/claude-code`                                           | `claude --version`                          |
| Anthropic API key (optional) | Autopilot and call summaries only                                                              | console.anthropic.com                                                          |                                             |

Required: Node, Yarn, Docker (running), a tunnel (for local development), a Twilio account and an MCP client. Optional: the Anthropic API key.

Twilio Trial accounts can only call numbers listed under Phone Numbers → Verified Caller IDs. The person answering must press a key after the trial announcement before the call reaches the server.

## How a call works

1. `place_call` returns a `call_id` immediately. The phone rings in the background.
2. The agent loops on `wait_for_events` with a cursor. This is a long-poll: it returns the moment the other party finishes speaking, or after `timeout_ms` (25 s max).
3. In **agent** mode the agent answers each `caller.utterance` with `say`. If it is slow, the server plays a short filler after `FILLER_DELAY_MS`. After `AGENT_TIMEOUT_MS` it either hands the call to autopilot or keeps playing fillers, depending on the call's `fallback`.
4. In **autopilot** mode Claude streams replies straight into the call. The agent watches the events and can:
   - answer `autopilot.question` with `send_instruction`
   - take over with `set_responder mode=agent`
5. `call.ended` carries the final status and a summary. `get_call` returns the full transcript.

Several calls can run at once. `wait_for_events` with `call_id: "*"` follows all of them.

Turn-taking:

- Twilio's turn detection decides when the other person has finished speaking, rather than ending the turn at the first pause.
- Short acknowledgements ("mm-hmm") don't interrupt.
- While the other person is talking, fillers are skipped, and anything the agent says is held until they finish.

Restarts:

- Calls survive a server restart. Twilio reconnects the voice WebSocket (`applicationReconnect`), and the server rebuilds the call from its stored events.
- Calls that nobody reconnects within `RECONNECT_GRACE_MS` are hung up.

| Tool                               | Purpose                                                                                             |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| `place_call`                       | Start a call: `to`, `goal`, `context`, `opening_line`, `responder`, `fallback`, `voice`, `language` |
| `wait_for_events`                  | Long-poll a call's event stream, or all calls with `*`                                              |
| `say`                              | Speak (optionally `end_call_after`)                                                                 |
| `send_digits`                      | DTMF tones for phone menus                                                                          |
| `set_responder`                    | Switch between agent and autopilot                                                                  |
| `send_instruction`                 | Private guidance for the autopilot, and answers to its questions                                    |
| `hangup`, `get_call`, `list_calls` | Control and history                                                                                 |

## Setup

Install the [prerequisites](#before-you-start) first.

1. `yarn install`, then `yarn setup` to create `.env` from `.env.example`. Run `yarn preflight` to check what's still missing.
2. Expose the API: `cloudflared tunnel --url http://localhost:3011` (or `ngrok http 3011`), then set `PUBLIC_URL` to the HTTPS URL it prints.
3. Fill in `.env`:
   - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`.
   - `MCP_TOKEN`, for example from `openssl rand -hex 24`.
   - `ALLOWED_DESTINATIONS`: the numbers or prefixes you may call. Empty blocks every call.
   - `ANTHROPIC_API_KEY` to enable autopilot and call summaries.
4. `yarn start` runs Postgres, the migrations, the API on http://localhost:3011/api and the call console on http://localhost:5173.
5. Connect an agent, in one of two ways:

   - **stdio**: the client launches the server itself. Build once with `yarn build`, then:
     ```
     claude mcp add phone -- node /absolute/path/to/twilio-mcp/apps/api/dist/stdio.js
     ```
     The stdio process reads the repo's `.env`, and it also runs the HTTP server that Twilio calls (webhooks and the voice WebSocket) on `PORT`. Run one server per database: either stdio or `yarn start`, not both.
   - **HTTP**: connect to a running server (`yarn start`):
     ```
     claude mcp add --transport http phone http://localhost:3011/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"
     ```

Twilio trial accounts can only call verified numbers. Callers hear `AI_DISCLOSURE` first. Recording is off. Check the consent and robocall rules (for example the US TCPA) for the places you call.

### Tuning

- Autopilot model: `AUTOPILOT_MODEL` and `AUTOPILOT_EFFORT`. The default is `claude-opus-5-5` at `low` effort. `claude-haiku-5-5` is faster and cheaper.
- Voice: `TTS_PROVIDER`, `DEFAULT_VOICE`, `DEFAULT_LANGUAGE`. You can also set them per call.
- Limits: `MAX_CONCURRENT_CALLS`, `MAX_CALL_SECONDS`.
- Timing: `FILLER_DELAY_MS`, `AGENT_TIMEOUT_MS`, `SUPERVISOR_WAIT_MS`, `TURN_MIN_SILENCE_MS`, `RECONNECT_GRACE_MS`.

## Layout

```
apps/api/src/modules/calls      call state, event log + long-poll, responder switching, REST + SSE for the console
apps/api/src/modules/twilio     REST dialing, TwiML + status webhooks, ConversationRelay WebSocket
apps/api/src/modules/autopilot  Claude responder and call summaries
apps/api/src/modules/mcp        MCP tools via @nestjs/mcp: Streamable HTTP (/api/mcp) and stdio (dist/stdio.js)
apps/web                        call console: call list and live transcripts
packages/contracts              tool schemas, call and event types
packages/database               Prisma schema (Call, CallEvent)
```

Scripts: `yarn dev`, `yarn build`, `yarn lint`, `yarn typecheck`, `yarn test`, `yarn db:migrate`, `yarn infra:up|down`. See `CLAUDE.md` and `docs/`.
