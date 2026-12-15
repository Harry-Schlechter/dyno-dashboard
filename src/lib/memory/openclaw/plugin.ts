// OpenClaw provides this SDK module at plugin runtime; the dashboard checkout
// intentionally does not depend on the Gateway package.
// @ts-ignore -- resolved by the installed OpenClaw host, not CRA's package graph
import { defineToolPlugin } from 'openclaw/plugin-sdk/tool-plugin';
import { createMemoryDatabaseFromEnv } from './database';
import { createMemoryToolSet } from './toolset';
import { Type } from '@sinclair/typebox';
import { runGatewayHistoryDryRun } from './gatewayAgentTurn';

const configSchema = Type.Object({
  autoCaptureSessionKeys: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 300 }), { maxItems: 50 })),
}, { additionalProperties: false });
const defs = createMemoryToolSet(() => createMemoryDatabaseFromEnv(process.env), true);
defs.push({
  name: 'memory_history_dry_run',
  description: 'Dry-run one bounded page from the native sessions_history tool. First call sessions_history with conversationOnly=true and limit<=64, then pass its complete response here. Uses the host model to extract and validate source-backed claims; never writes to the database or saves a checkpoint.',
  parameters: Type.Object({
    historyPage: Type.Object({
      sessionKey: Type.String({ minLength: 1, maxLength: 300 }),
      messages: Type.Array(Type.Any(), { maxItems: 64 }),
      truncated: Type.Optional(Type.Boolean()),
      contentTruncated: Type.Optional(Type.Boolean()),
      droppedMessages: Type.Optional(Type.Boolean()),
      hasMore: Type.Optional(Type.Boolean()),
      olderCursor: Type.Optional(Type.String()),
      newerCursor: Type.Optional(Type.String()),
      nextOffset: Type.Optional(Type.Integer({ minimum: 0 })),
      sessionId: Type.Optional(Type.String()),
      session_id: Type.Optional(Type.String()),
      transcriptSessionId: Type.Optional(Type.String()),
      session_uuid: Type.Optional(Type.String()),
    }, { additionalProperties: true }),
    mode: Type.Union([Type.Literal('historical-backfill'), Type.Literal('daily-incremental')]),
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 64 })),
  }, { additionalProperties: false }),
  outputSchema: Type.Object({
    session_key: Type.String(), mode: Type.String(), messages: Type.Integer(), writes: Type.Integer(),
    source_keys: Type.Array(Type.String()), has_more: Type.Boolean(), checkpoint_saved: Type.Boolean(),
    dry_run: Type.Boolean(), next_request: Type.Null(),
  }, { additionalProperties: false }),
  execute: async (input: any, _config: unknown, context: any) => {
    const result = await runGatewayHistoryDryRun({
      historyPage: input.historyPage, mode: input.mode, limit: input.limit, runtimeLlm: context.api.runtime.llm,
    });
    return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
  },
});

export default defineToolPlugin({
  id: 'dyno-memory',
  name: 'Dyno Memory',
  description: 'Owner-scoped memory graph tools.',
  configSchema,
  tools: (tool: (definition: any) => any) => defs.map((d) => tool(d as any)),
});
