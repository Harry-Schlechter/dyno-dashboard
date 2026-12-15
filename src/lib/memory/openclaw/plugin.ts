// OpenClaw provides this SDK module at plugin runtime; the dashboard checkout
// intentionally does not depend on the Gateway package.
// @ts-ignore -- resolved by the installed OpenClaw host, not CRA's package graph
import { defineToolPlugin } from 'openclaw/plugin-sdk/tool-plugin';
import { createMemoryDatabaseFromEnv } from './database';
import { createMemoryToolSet } from './toolset';

const defs = createMemoryToolSet(() => createMemoryDatabaseFromEnv(process.env));

export default defineToolPlugin({
  id: 'dyno-memory',
  name: 'Dyno Memory',
  description: 'Owner-scoped memory graph tools.',
  tools: (tool: (definition: any) => any) => defs.map((d) => tool(d as any)),
});
