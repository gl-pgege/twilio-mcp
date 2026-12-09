import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { McpStdioLogger, McpStdioServer } from '@nestjs/mcp';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const logger = new McpStdioLogger();
Logger.overrideLogger(logger);

const { createApp } = await import('./bootstrap.js');
const app = await createApp(logger);
await app.get(McpStdioServer).listen();
await app.close();
