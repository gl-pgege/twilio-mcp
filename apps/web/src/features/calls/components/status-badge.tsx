import { cn } from 'cn';
import { isTerminalStatus, type CallStatus } from '@twilio-mcp/contracts';

export const StatusBadge = ({ status }: { status: CallStatus }) => (
  <span
    className={cn(
      'rounded-full px-2 py-0.5 text-xs font-medium',
      status === 'in-progress' && 'bg-success text-success-foreground',
      !isTerminalStatus(status) && status !== 'in-progress' && 'bg-accent text-accent-foreground',
      status === 'completed' && 'bg-muted text-muted-foreground',
      isTerminalStatus(status) &&
        status !== 'completed' &&
        'bg-destructive text-destructive-foreground',
    )}
  >
    {status}
  </span>
);
