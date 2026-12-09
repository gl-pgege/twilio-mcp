import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';

const proxyHeaders = ['x-forwarded-for', 'cf-connecting-ip', 'x-real-ip', 'forwarded'];

const isLoopback = (address = '') =>
  address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';

@Injectable()
export class LocalOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const proxied = proxyHeaders.some((header) => request.headers[header] !== undefined);
    if (proxied || !isLoopback(request.socket.remoteAddress)) {
      throw new ForbiddenException('The call console API is only available from this machine');
    }
    return true;
  }
}
