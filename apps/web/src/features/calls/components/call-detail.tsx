import { Link } from 'react-router';
import { cn } from 'cn';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useCall } from '../api/get-call';
import { StatusBadge } from './status-badge';

export const CallDetail = ({ id }: { id: string }) => {
  const call = useCall(id);

  if (call.isPending) return <p className="text-muted-foreground">Loading…</p>;
  if (call.isError) return <p className="text-destructive">{call.error.message}</p>;
  const data = call.data;

  return (
    <div className="flex flex-col gap-4">
      <Link to="/" className="text-sm text-primary underline">
        All calls
      </Link>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{data.to}</h1>
        <StatusBadge status={data.status} />
      </div>
      <Card>
        <CardContent className="flex flex-col gap-2">
          <p>
            <span className="text-muted-foreground">Goal: </span>
            {data.goal}
          </p>
          <p>
            <span className="text-muted-foreground">Responder: </span>
            {data.responder}
          </p>
          {data.summary && (
            <p>
              <span className="text-muted-foreground">Summary: </span>
              {data.summary}
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Transcript</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {data.transcript.length === 0 && (
            <p className="text-muted-foreground">Nothing said yet.</p>
          )}
          {data.transcript.map((entry) => (
            <div
              key={`${entry.at}-${entry.speaker}-${entry.text.slice(0, 16)}`}
              className={cn(
                'max-w-[85%] rounded-lg px-3 py-2',
                entry.speaker === 'caller'
                  ? 'self-end bg-muted'
                  : 'self-start bg-accent text-accent-foreground',
              )}
            >
              <p className="text-xs text-muted-foreground">
                {entry.speaker === 'caller' ? 'Them' : entry.speaker}
              </p>
              <p>{entry.text}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
};
