import type { CallEvent as CallEventRecord, PrismaClient } from '@twilio-mcp/database';

type StatusWhere = { status?: { in?: string[]; notIn?: string[] } };

const matchesStatus = (where?: StatusWhere) => (record: Record<string, unknown>) => {
  const status = record.status as string;
  if (where?.status?.in && !where.status.in.includes(status)) return false;
  if (where?.status?.notIn?.includes(status)) return false;
  return true;
};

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
      findMany: vi.fn(async ({ where }: { where?: StatusWhere } = {}) =>
        [...calls.values()].filter(matchesStatus(where)),
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: { in: string[] } };
          data: Record<string, unknown>;
        }) => {
          for (const id of where.id.in) calls.set(id, { ...calls.get(id), ...data });
          return { count: where.id.in.length };
        },
      ),
      count: vi.fn(
        async ({ where }: { where?: StatusWhere } = {}) =>
          [...calls.values()].filter(matchesStatus(where)).length,
      ),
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
