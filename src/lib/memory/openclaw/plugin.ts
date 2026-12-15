// OpenClaw provides this SDK module at plugin runtime; the dashboard checkout
// intentionally does not depend on the Gateway package.
// @ts-ignore -- resolved by the installed OpenClaw host, not CRA's package graph
import { defineToolPlugin } from 'openclaw/plugin-sdk/tool-plugin';
import { createMemoryDatabaseFromEnv } from './database';
import { createMemoryToolSet } from './toolset';
import { Type } from '@sinclair/typebox';

const configSchema = Type.Object({
  autoCaptureSessionKeys: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 300 }), { maxItems: 50 })),
}, { additionalProperties: false });
const defs = createMemoryToolSet(() => createMemoryDatabaseFromEnv(process.env), true);

export default defineToolPlugin({
  id: 'dyno-memory',
  name: 'Dyno Memory',
  description: 'Owner-scoped memory graph tools.',
  configSchema,
  tools: (tool: (definition: any) => any) => defs.map((d) => tool(d as any)),
});
