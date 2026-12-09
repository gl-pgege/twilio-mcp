import { Global, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createPrismaClient, PrismaClient } from '@twilio-mcp/database';
import { env } from '../config/env.js';

@Global()
@Module({
  providers: [{ provide: PrismaClient, useFactory: () => createPrismaClient(env.DATABASE_URL) }],
  exports: [PrismaClient],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(private readonly prisma: PrismaClient) {}

  onApplicationShutdown() {
    return this.prisma.$disconnect();
  }
}
