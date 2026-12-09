import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import twilio from 'twilio';
import { WebSocketServer, type WebSocket } from 'ws';
import { CallsService } from '../calls/calls.service.js';
import { RelaySession } from './relay-session.js';
import { relayUrl, TWILIO_CONFIG, type TwilioConfig } from './twilio.config.js';

const RELAY_PATH = /^\/api\/twilio\/relay\/([0-9a-f-]{36})$/i;

@Injectable()
export class RelayServer implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(RelayServer.name);
  private readonly wss = new WebSocketServer({ noServer: true });

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly calls: CallsService,
    @Inject(TWILIO_CONFIG) private readonly config: TwilioConfig,
  ) {}

  onApplicationBootstrap() {
    this.adapterHost.httpAdapter.getHttpServer().on('upgrade', this.onUpgrade);
  }

  onApplicationShutdown() {
    this.wss.close();
  }

  private readonly onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = (request.url ?? '').split('?')[0];
    const callId = RELAY_PATH.exec(path)?.[1];
    if (!callId) return;
    const reason = !this.calls.isLive(callId)
      ? 'call is not live'
      : !this.validSignature(request, callId)
        ? 'invalid Twilio signature'
        : null;
    if (reason) {
      this.logger.warn(`Rejected relay connection for ${callId}: ${reason}`);
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    this.logger.log(`Relay connected for ${callId}`);
    this.wss.handleUpgrade(request, socket, head, (ws) => this.connect(ws, callId));
  };

  private validSignature(request: IncomingMessage, callId: string) {
    if (!this.config.validateSignatures) return true;
    const signature = request.headers['x-twilio-signature'];
    if (typeof signature !== 'string') return false;
    return twilio.validateRequest(
      this.config.authToken,
      signature,
      relayUrl(this.config, callId),
      {},
    );
  }

  private connect(ws: WebSocket, callId: string) {
    const calls = this.calls;
    const session: RelaySession = new RelaySession(ws, {
      connected: async (relay) => {
        const { greeting } = await calls.connectSettings(callId);
        await calls.attachSession(callId, relay, greeting);
      },
      speech: (text) => calls.onCallerSpeech(callId, text),
      interrupted: (heardUntil) => calls.onCallerInterrupt(callId, heardUntil),
      digit: (digit) => calls.onCallerDigit(callId, digit),
      failed: (message) => calls.onSessionError(callId, message),
    });
    ws.on('message', (data) => {
      session.receive(data.toString()).catch((error: unknown) => {
        this.logger.error(`Relay message failed on ${callId}: ${String(error)}`);
      });
    });
    ws.on('close', () => calls.detachSession(callId, session));
  }
}
