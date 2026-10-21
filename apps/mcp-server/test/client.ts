import { createFakeAiClient } from '@go-ship/ai';
import { createServiceContext } from '@go-ship/services';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../src/server';

/** Scripted MCP client connected to a fresh server with an in-memory DB and the fake AI. */
export async function connectTestClient() {
  const server = createMcpServer(
    createServiceContext({ dbPath: ':memory:', ai: createFakeAiClient() }),
  );
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'go-ship-test', version: '0.0.0' });
  await Promise.all([server.connect(serverT), client.connect(clientT)]);

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await client.callTool({ name, arguments: args });
    const text = (res.content as { type: string; text: string }[])[0]?.text ?? '';
    return {
      isError: res.isError === true,
      text,
      data: res.isError ? null : (res.structuredContent as any),
    };
  };
  return { client, call };
}
