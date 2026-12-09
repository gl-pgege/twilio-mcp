import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';

const app = await NestFactory.create(AppModule.register(env.ENABLED_MODULES));
app.setGlobalPrefix('api');
app.useGlobalPipes(new StandardSchemaValidationPipe());
app.enableCors({ origin: env.WEB_ORIGIN });
app.enableShutdownHooks();
await app.listen(env.PORT);
