import { queryOptions, useQuery } from '@tanstack/react-query';
import { CallSchema } from '@twilio-mcp/contracts';
import { api } from '@/lib/api-client';

export const callsQueryKey = ['calls'] as const;

export const callsQueryOptions = () =>
  queryOptions({
    queryKey: callsQueryKey,
    queryFn: async () => CallSchema.array().parse(await api.get('/calls?limit=50')),
    refetchInterval: 3_000,
  });

export const useCalls = () => useQuery(callsQueryOptions());
