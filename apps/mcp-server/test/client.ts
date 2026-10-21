import { createFakeAiClient, type AiClient } from '@go-ship/ai';
import { createServiceContext } from '@go-ship/services';
import type { UrlFetchResult } from '@go-ship/ingest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMcpServer } from '../src/server';

/** Offline link fetcher for tests: example.com pages work, anything else fails. */
export const stubFetch = async (url: string): Promise<UrlFetchResult> =>
  url.includes('example.com')
    ? {
        status: 'ok',
        title: 'Example Coffee',
        excerpt: 'Menu, loyalty stars',
        content: 'Menu: latte, espresso. Loyalty: earn stars.',
      }
    : { status: 'failed', error: 'The page could not be reached' };

export function testContext(ai: AiClient = createFakeAiClient()) {
  return createServiceContext({
    dbPath: ':memory:',
    ai,
    fetchUrl: stubFetch,
    uploadDir: mkdtempSync(join(tmpdir(), 'goship-')),
  });
}

/** Scripted MCP client connected to a fresh server (in-memory DB, fake AI unless given). */
export async function connectTestClient(ai?: AiClient) {
  const ctx = testContext(ai);
  const server = createMcpServer(ctx);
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
  return { client, call, ctx };
}

export type Call = Awaited<ReturnType<typeof connectTestClient>>['call'];

/** Module 01 → Refine: start, analyze, refine. Returns the project id. */
export async function startAndRefine(
  call: Call,
  text: string,
  extra: Record<string, unknown> = {},
) {
  const started = await call('start_project', { text, ...extra });
  if (started.isError) throw new Error(started.text);
  const id = started.data.project.id as string;
  const analyzed = await call('analyze_project', { projectId: id });
  if (analyzed.isError) throw new Error(analyzed.text);
  await call('refine_idea', { projectId: id });
  return id;
}

/** Answers rounds until done (or `stop` matches a question), accepting recommendations by default. */
export async function grillUntil(
  call: Call,
  projectId: string,
  answer: (q: any) => Record<string, unknown> = () => ({ accept: true }),
  stop: (q: any) => boolean = () => false,
  maxRounds = 20,
) {
  let { round } = (await call('grill_round', { projectId })).data;
  const asked: any[] = [];
  for (let i = 0; i < maxRounds && !round.done; i++) {
    const hit = round.questions.find(stop);
    if (hit) return { round, stopped: hit, asked };
    const r = await call('grill_answer_round', {
      projectId,
      answers: round.questions.map((q: any) => ({ questionId: q.id, ...answer(q) })),
    });
    if (r.isError) throw new Error(r.text);
    asked.push(...round.questions);
    round = r.data.round;
  }
  return { round, stopped: null, asked };
}
