import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import twilio from 'twilio';
import { TWILIO_CONFIG, type TwilioConfig } from './twilio.config.js';

@Injectable()
export class TwilioSignatureGuard implements CanActivate {
  constructor(@Inject(TWILIO_CONFIG) private readonly config: TwilioConfig) {}

  canActivate(context: ExecutionContext) {
    if (!this.config.validateSignatures) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const signature = request.header('x-twilio-signature') ?? '';
    const url = `${this.config.publicUrl}${request.originalUrl}`;
    const params = (request.body ?? {}) as Record<string, string>;
    if (!twilio.validateRequest(this.config.authToken, signature, url, params)) {
      new Logger(TwilioSignatureGuard.name).warn(
        `Rejected webhook with invalid signature: ${request.originalUrl}`,
      );
      throw new ForbiddenException('Invalid Twilio signature');
    }
    return true;
  }
}
