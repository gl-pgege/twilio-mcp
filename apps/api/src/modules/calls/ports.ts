import type { CallStatus } from '@twilio-mcp/contracts';

export interface PlaceCallRequest {
  callId: string;
  to: string;
  timeLimitSeconds: number;
}

export interface TelephonyProvider {
  readonly from: string;
  placeCall(request: PlaceCallRequest): Promise<{ providerCallId: string }>;
  hangup(providerCallId: string): Promise<void>;
  getStatus(providerCallId: string): Promise<string>;
}

export interface VoiceSession {
  speak(token: string, last: boolean): void;
  sendDigits(digits: string): void;
  end(): void;
}

export interface TranscriptLine {
  speaker: 'caller' | 'assistant';
  text: string;
}

export interface AutopilotCall {
  to: string;
  goal: string;
  context: string;
}

export interface AutopilotContext {
  call: AutopilotCall;
  transcript(): TranscriptLine[];
  instructions(): string[];
  speak(token: string, last: boolean): void;
  said(text: string): void;
  sendDigits(digits: string): void;
  endCall(): void;
  askSupervisor(question: string): Promise<string | null>;
}

export interface AutopilotSession {
  respond(): Promise<void>;
  abort(): void;
}

export interface AutopilotDriver {
  start(context: AutopilotContext): AutopilotSession;
  summarize(call: AutopilotCall, transcript: TranscriptLine[]): Promise<string | null>;
}

export const providerStatusMap: Record<string, CallStatus> = {
  queued: 'queued',
  initiated: 'initiated',
  ringing: 'ringing',
  'in-progress': 'in-progress',
  answered: 'in-progress',
  completed: 'completed',
  busy: 'busy',
  'no-answer': 'no-answer',
  failed: 'failed',
  canceled: 'canceled',
};
