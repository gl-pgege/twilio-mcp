import type { CallEvent as CallEventRecord, PrismaClient } from '@twilio-mcp/database';

export const fakePrisma = () => {
  const calls = new Map<string, Record<string, unknown>>();
  const events: CallEventRecord[] = [];
  let seq = 0;
  const matchesEvent =
    (where: { seq?: { gt: number }; callId?: string }) => (event: CallEventRecord) =>
      event.seq > (where.seq?.gt ?? 0) && (!where.callId || event.callId === where.callId);
  const prisma = {
    call: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const record = {
          id: crypto.randomUUID(),
          context: '',
          openingLine: null,
          voice: null,
          language: null,
          summary: null,
          providerCallId: null,
          createdAt: new Date(),
          answeredAt: null,
          endedAt: null,
          ...data,
        };
        calls.set(record.id, record);
        return record;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const record = { ...calls.get(where.id), ...data };
          calls.set(where.id, record);
          return record;
        },
      ),
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) => calls.get(where.id) ?? null,
      ),
      findMany: vi.fn(async () => [...calls.values()]),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    callEvent: {
      create: vi.fn(async ({ data }: { data: { callId: string; type: string; data: unknown } }) => {
        seq += 1;
        const record = { seq, createdAt: new Date(), ...data } as CallEventRecord;
        events.push(record);
        return record;
      }),
      findMany: vi.fn(
        async ({
          where,
          take,
        }: {
          where: { seq?: { gt: number }; callId?: string };
          take?: number;
        }) => events.filter(matchesEvent(where)).slice(0, take),
      ),
      findFirst: vi.fn(async () => events.at(-1) ?? null),
    },
  };
  return { prisma: prisma as unknown as PrismaClient, calls, events };
};
