#!/usr/bin/env -S npx tsx
import {
  AI_NOT_CONFIGURED_MESSAGE,
  aiProviderFromEnv,
  createServiceContext,
} from '@go-ship/services';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { fileURLToPath } from 'node:url';
import { createMcpServer } from './server';

// Default DB lives at the repo root so the MCP server and the web app share the same data.
const defaultDb = fileURLToPath(new URL('../../../go-ship.db', import.meta.url));
const server = createMcpServer(
  createServiceContext({ dbPath: process.env.GO_SHIP_DB_PATH ?? defaultDb }),
);
await server.connect(new StdioServerTransport());
console.error(`Go Ship MCP server running on stdio (AI: ${aiProviderFromEnv()})`);
if (aiProviderFromEnv() === 'none') console.error(`WARNING: ${AI_NOT_CONFIGURED_MESSAGE}`);
