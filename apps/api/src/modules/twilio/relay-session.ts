import type { VoiceSession } from '../calls/ports.js';

export interface RelaySocket {
  send(data: string): void;
}

export interface RelayHandler {
  connected(session: RelaySession, reconnect: boolean): Promise<void>;
  speechStarted(): Promise<void>;
  speech(text: string): Promise<void>;
  interrupted(heardUntil: string): Promise<void>;
  digit(digit: string): Promise<void>;
  failed(message: string): Promise<void>;
}

type InboundMessage =
  | { type: 'setup'; connectionType?: string }
  | { type: 'prompt'; voicePrompt?: string; last?: boolean; turnState?: string }
  | { type: 'interrupt'; utteranceUntilInterrupt?: string }
  | { type: 'dtmf'; digit?: string }
  | { type: 'error'; description?: string }
  | { type: string };

export class RelaySession implements VoiceSession {
  constructor(
    private readonly socket: RelaySocket,
    private readonly handler: RelayHandler,
  ) {}

  speak(token: string, last: boolean) {
    this.send({ type: 'text', token, last });
  }

  sendDigits(digits: string) {
    this.send({ type: 'sendDigits', digits });
  }

  end() {
    this.send({ type: 'end' });
  }

  async receive(raw: string) {
    let message: InboundMessage;
    try {
      message = JSON.parse(raw) as InboundMessage;
    } catch {
      return;
    }
    if (message.type === 'setup') {
      const reconnect = 'connectionType' in message && message.connectionType === 'reconnect';
      return this.handler.connected(this, reconnect);
    }
    if (message.type === 'prompt' && 'turnState' in message && message.turnState === 'start') {
      return this.handler.speechStarted();
    }
    if (message.type === 'prompt' && 'voicePrompt' in message) {
      const text = message.voicePrompt?.trim();
      if (text && message.last !== false) await this.handler.speech(text);
      return;
    }
    if (message.type === 'interrupt' && 'utteranceUntilInterrupt' in message) {
      return this.handler.interrupted(message.utteranceUntilInterrupt ?? '');
    }
    if (message.type === 'dtmf' && 'digit' in message && message.digit) {
      return this.handler.digit(message.digit);
    }
    if (message.type === 'error' && 'description' in message) {
      return this.handler.failed(message.description ?? 'Unknown relay error');
    }
  }

  private send(message: Record<string, unknown>) {
    this.socket.send(JSON.stringify(message));
  }
}
