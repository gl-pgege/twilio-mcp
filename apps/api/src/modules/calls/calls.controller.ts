import { Controller, Get, Param, Query, Sse, UseGuards, type MessageEvent } from '@nestjs/common';
import { Observable } from 'rxjs';
import { z } from 'zod';
import { ListCallsQuerySchema, type CallEvent, type ListCalls } from '@twilio-mcp/contracts';
import { CallEventLog } from './call-event-log.js';
import { CallsService } from './calls.service.js';
import { LocalOnlyGuard } from './local-only.guard.js';

const IdSchema = z.uuid();
const AfterSchema = z.coerce.number().int().min(0).default(0);

@Controller('calls')
@UseGuards(LocalOnlyGuard)
export class CallsController {
  constructor(
    private readonly calls: CallsService,
    private readonly log: CallEventLog,
  ) {}

  @Get()
  list(@Query({ schema: ListCallsQuerySchema }) query: ListCalls) {
    return this.calls.listCalls(query);
  }

  @Get(':id')
  get(@Param('id', { schema: IdSchema }) id: string) {
    return this.calls.getCall(id);
  }

  @Sse(':id/events')
  events(
    @Param('id', { schema: IdSchema }) id: string,
    @Query('after', { schema: AfterSchema }) after: number,
  ): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      let cursor = after;
      let replaying = true;
      const buffered: CallEvent[] = [];
      const send = (event: CallEvent) => {
        if (event.seq <= cursor) return;
        cursor = event.seq;
        subscriber.next({ id: String(event.seq), type: event.type, data: event });
      };
      const unsubscribe = this.log.subscribe((event) => {
        if (event.callId !== id) return;
        if (replaying) buffered.push(event);
        else send(event);
      });
      this.log
        .list({ callId: id, after, limit: 2_000 })
        .then((events) => {
          events.forEach(send);
          buffered.forEach(send);
          replaying = false;
        })
        .catch((error: unknown) => subscriber.error(error));
      return unsubscribe;
    });
  }
}
