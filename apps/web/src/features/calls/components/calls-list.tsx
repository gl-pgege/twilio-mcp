import { Link } from 'react-router';
import { Card, CardContent } from '@/components/ui/card';
import { useCalls } from '../api/get-calls';
import { StatusBadge } from './status-badge';

const formatTime = (iso: string) => new Date(iso).toLocaleString();

export const CallsList = () => {
  const calls = useCalls();

  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">Calls</h1>
      {calls.isPending && <p className="text-muted-foreground">Loading…</p>}
      {calls.isError && <p className="text-destructive">{calls.error.message}</p>}
      {calls.data?.length === 0 && (
        <p className="text-muted-foreground">
          No calls yet. Agents place calls through the MCP endpoint.
        </p>
      )}
      {calls.data?.map((call) => (
        <Link key={call.id} to={`/calls/${call.id}`} className="block">
          <Card size="sm" className="transition-colors hover:bg-accent">
            <CardContent className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-medium">{call.to}</p>
                <p className="truncate text-muted-foreground">{call.goal}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StatusBadge status={call.status} />
                <span className="text-xs text-muted-foreground">{formatTime(call.createdAt)}</span>
              </div>
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  );
};
