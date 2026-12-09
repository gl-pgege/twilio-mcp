import { Module } from '@nestjs/common';
import { CallEventLog } from './call-event-log.js';
import { CallsController } from './calls.controller.js';
import { CallsService } from './calls.service.js';

@Module({
  controllers: [CallsController],
  providers: [CallsService, CallEventLog],
  exports: [CallsService, CallEventLog],
})
export class CallsModule {}
