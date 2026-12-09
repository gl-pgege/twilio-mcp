import type { Call as CallRecord } from '@twilio-mcp/database';
import type { AgentFallback, CallEvent, ResponderMode } from '@twilio-mcp/contracts';
import type { AutopilotSession, TranscriptLine, VoiceSession } from './ports.js';

export interface SpeechChunk {
  token: string;
  last: boolean;
}

export interface CallRuntime {
  id: string;
  to: string;
  goal: string;
  context: string;
  mode: ResponderMode;
  fallback: AgentFallback;
  providerCallId?: string;
  session?: VoiceSession;
  pending: SpeechChunk[];
  held: SpeechChunk[];
  callerSpeaking: boolean;
  holdTimer?: NodeJS.Timeout;
  awaitingReply: boolean;
  fillersThisTurn: number;
  fillerTimer?: NodeJS.Timeout;
  agentTimer?: NodeJS.Timeout;
  autopilot?: AutopilotSession;
  instructions: string[];
  transcript: TranscriptLine[];
  supervisorWaiters: ((answer: string) => void)[];
  ending: boolean;
}

export const createRuntime = (record: CallRecord): CallRuntime => ({
  id: record.id,
  to: record.to,
  goal: record.goal,
  context: record.context,
  mode: record.responder as ResponderMode,
  fallback: record.fallback as AgentFallback,
  providerCallId: record.providerCallId ?? undefined,
  pending: [],
  held: [],
  callerSpeaking: false,
  awaitingReply: false,
  fillersThisTurn: 0,
  instructions: [],
  transcript: [],
  supervisorWaiters: [],
  ending: false,
});

export const replayEvents = (runtime: CallRuntime, events: CallEvent[]) => {
  for (const event of events) {
    if (event.type === 'caller.utterance') {
      runtime.transcript.push({ speaker: 'caller', text: event.data.text });
    } else if (event.type === 'assistant.said') {
      runtime.transcript.push({ speaker: 'assistant', text: event.data.text });
    } else if (event.type === 'caller.interrupted') {
      const last = runtime.transcript.at(-1);
      if (last?.speaker === 'assistant' && event.data.heardUntil) {
        last.text = `${event.data.heardUntil}…`;
      }
    } else if (event.type === 'supervisor.instruction') {
      runtime.instructions.push(event.data.text);
    }
  }
  runtime.awaitingReply = runtime.transcript.at(-1)?.speaker === 'caller';
  return runtime;
};
