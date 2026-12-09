import { Injectable } from '@nestjs/common';
import { PrismaClient, type CallEvent as CallEventRecord } from '@twilio-mcp/database';
import type { CallEvent, NewCallEvent } from '@twilio-mcp/contracts';

type Listener = (event: CallEvent) => void;

const toEvent = (record: CallEventRecord) =>
  ({
    seq: record.seq,
    callId: record.callId,
    at: record.createdAt.toISOString(),
    type: record.type,
    data: record.data,
  }) as CallEvent;

export interface EventQuery {
  callId?: string;
  after: number;
  limit?: number;
}

@Injectable()
export class CallEventLog {
  private readonly listeners = new Set<Listener>();
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly prisma: PrismaClient) {}

  append(callId: string, event: NewCallEvent): Promise<CallEvent> {
    const write = this.tail.then(async () => {
      const record = await this.prisma.callEvent.create({
        data: { callId, type: event.type, data: event.data },
      });
      const saved = toEvent(record);
      for (const listener of this.listeners) listener(saved);
      return saved;
    });
    this.tail = write.catch(() => undefined);
    return write;
  }

  async list({ callId, after, limit = 100 }: EventQuery) {
    const records = await this.prisma.callEvent.findMany({
      where: { seq: { gt: after }, ...(callId ? { callId } : {}) },
      orderBy: { seq: 'asc' },
      take: limit,
    });
    return records.map(toEvent);
  }

  async latestSeq() {
    const latest = await this.prisma.callEvent.findFirst({ orderBy: { seq: 'desc' } });
    return latest?.seq ?? 0;
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async wait(query: EventQuery, timeoutMs: number, signal?: AbortSignal) {
    let wake!: () => void;
    const woken = new Promise<void>((resolve) => (wake = resolve));
    const unsubscribe = this.subscribe((event) => {
      if (event.seq > query.after && (!query.callId || event.callId === query.callId)) wake();
    });
    try {
      const existing = await this.list(query);
      if (existing.length || timeoutMs === 0 || signal?.aborted) return existing;
      const timer = setTimeout(wake, timeoutMs);
      signal?.addEventListener('abort', wake, { once: true });
      await woken;
      clearTimeout(timer);
      signal?.removeEventListener('abort', wake);
      return this.list(query);
    } finally {
      unsubscribe();
    }
  }
}
