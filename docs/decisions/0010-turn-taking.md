# 0010: Turn-taking on calls

In the first live test the agent talked over the caller, for two reasons:

- The caller's turn ended at the first short pause, so one sentence arrived as two utterances.
- A filler started about 1.2 s later, while the caller was still speaking.

ConversationRelay now runs with these settings:

- `turnDetection` decides whether the caller has actually finished their thought. `turnMinSilence` is set by `TURN_MIN_SILENCE_MS` (default 500 ms).
- `ignorebackchannel` stops short acknowledgements from interrupting.
- `echoPromptFiltering` stops our own speech from being transcribed as the caller's.
- `partialPrompts` with `includeInPrompt="turn-state"` reports when the caller starts speaking (`turnState: "start"`).

When the caller starts speaking, the server:

- cancels any pending filler
- stops the autopilot mid-stream
- holds any agent `say` (the tool returns `held: true`) until the caller's turn ends, or for at most 4 s if no end arrives

Held speech plays before the next turn starts.
