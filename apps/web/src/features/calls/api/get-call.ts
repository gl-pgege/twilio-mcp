import { useEffect } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { CallDetailSchema } from '@twilio-mcp/contracts';
import { env } from '@/config/env';
import { api } from '@/lib/api-client';

export const callQueryKey = (id: string) => ['calls', id] as const;

export const callQueryOptions = (id: string) =>
  queryOptions({
    queryKey: callQueryKey(id),
    queryFn: async () => CallDetailSchema.parse(await api.get(`/calls/${id}`)),
  });

export const useCall = (id: string) => {
  const queryClient = useQueryClient();
  const query = useQuery(callQueryOptions(id));
  const live = query.data?.live ?? false;
  const cursor = query.data?.cursor;

  useEffect(() => {
    if (!live || cursor === undefined) return;
    const source = new EventSource(`${env.VITE_API_URL}/calls/${id}/events?after=${cursor}`);
    const refresh = () => void queryClient.invalidateQueries({ queryKey: callQueryKey(id) });
    for (const type of [
      'caller.utterance',
      'assistant.said',
      'call.status',
      'responder.changed',
      'call.ended',
    ]) {
      source.addEventListener(type, refresh);
    }
    return () => source.close();
  }, [id, live, cursor, queryClient]);

  return query;
};
