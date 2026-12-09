import type { ExecutionContext } from '@nestjs/common';
import { LocalOnlyGuard } from './local-only.guard.js';

const contextFor = (remoteAddress: string, headers: Record<string, string> = {}) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ headers, socket: { remoteAddress } }) }),
  }) as unknown as ExecutionContext;

describe('LocalOnlyGuard', () => {
  const guard = new LocalOnlyGuard();

  it('allows direct loopback requests', () => {
    expect(guard.canActivate(contextFor('::1'))).toBe(true);
    expect(guard.canActivate(contextFor('127.0.0.1'))).toBe(true);
  });

  it('rejects requests that came through a tunnel or from another host', () => {
    expect(() =>
      guard.canActivate(contextFor('127.0.0.1', { 'cf-connecting-ip': '1.2.3.4' })),
    ).toThrow();
    expect(() => guard.canActivate(contextFor('::1', { 'x-forwarded-for': '1.2.3.4' }))).toThrow();
    expect(() => guard.canActivate(contextFor('192.168.1.20'))).toThrow();
  });
});
