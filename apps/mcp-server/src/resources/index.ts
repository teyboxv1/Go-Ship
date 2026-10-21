import { getBlueprint, getEventLog, getRawInput, type ServiceContext } from '@go-ship/services';
import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

type Reader = (ctx: ServiceContext, args: unknown) => unknown;

const RESOURCES: { name: string; path: string; read: Reader; description: string }[] = [
  {
    name: 'blueprint',
    path: 'blueprint',
    read: getBlueprint,
    description: 'Current project Blueprint',
  },
  {
    name: 'raw-input',
    path: 'raw-input',
    read: getRawInput,
    description: 'Input exactly as submitted',
  },
  { name: 'log', path: 'log', read: getEventLog, description: 'Event log of all actions' },
];

export function registerResources(server: McpServer, ctx: ServiceContext): void {
  for (const r of RESOURCES) {
    server.registerResource(
      r.name,
      new ResourceTemplate(`project://{projectId}/${r.path}`, { list: undefined }),
      { description: r.description, mimeType: 'application/json' },
      (uri, { projectId }) => ({
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(r.read(ctx, { projectId }), null, 2),
          },
        ],
      }),
    );
  }
}
