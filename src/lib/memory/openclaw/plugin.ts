// OpenClaw provides this SDK module at plugin runtime; the dashboard checkout
// intentionally does not depend on the Gateway package.
// @ts-ignore -- resolved by the installed OpenClaw host, not CRA's package graph
import { defineToolPlugin } from 'openclaw/plugin-sdk/tool-plugin';
import { createMemoryDatabaseFromEnv } from './database';
import { createMemoryToolSet } from './toolset';
import { Type } from '@sinclair/typebox';
import { bindMemoryRpcWriter, createFileCheckpointStore, processGatewayHistoryPage, resolveGatewayHistoryRequest } from './gatewayAgentTurn';
import extractionContract from './extraction-contract.json';

const sourceSchema = Type.Object({
  sessionKey: Type.String({ minLength: 1, maxLength: 300 }),
  sessionId: Type.String({ minLength: 36, maxLength: 36 }),
}, { additionalProperties: false });
const configSchema = Type.Object({
  autoCaptureSessionKeys: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 300 }), { maxItems: 50 })),
  // Explicit, operator-reviewed source allowlist. Empty/omitted means no history tools.
  historyImportSources: Type.Optional(Type.Array(sourceSchema, { maxItems: 10 })),
}, { additionalProperties: false });

const textResult = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }], details: value });
const modeSchema = Type.Union([Type.Literal('historical-backfill'), Type.Literal('daily-incremental')]);
const historyRequestSchema = Type.Object({
  sessionKey: Type.String({ minLength: 1, maxLength: 300 }),
  limit: Type.Integer({ minimum: 1, maximum: 64 }),
  conversationOnly: Type.Literal(true),
  cursor: Type.Optional(Type.String()),
  offset: Type.Optional(Type.Integer({ minimum: 0 })),
  messageId: Type.Optional(Type.String({ minLength: 1 })),
  sessionId: Type.Optional(Type.String({ minLength: 1 })),
}, { additionalProperties: false });
const historyPageSchema = Type.Object({
  sessionKey: Type.String({ minLength: 1, maxLength: 300 }),
  messages: Type.Array(Type.Any(), { maxItems: 64 }),
  truncated: Type.Optional(Type.Boolean()), contentTruncated: Type.Optional(Type.Boolean()),
  droppedMessages: Type.Optional(Type.Boolean()), hasMore: Type.Optional(Type.Boolean()),
  olderCursor: Type.Optional(Type.String()), newerCursor: Type.Optional(Type.String()),
  nextOffset: Type.Optional(Type.Integer({ minimum: 0 })), sessionId: Type.Optional(Type.String()),
  session_id: Type.Optional(Type.String()), transcriptSessionId: Type.Optional(Type.String()),
  session_uuid: Type.Optional(Type.String()),
}, { additionalProperties: true });
const extractionSchema = Type.Array(Type.Object({
  supporting_messages: Type.Array(Type.Object({
    message_id: Type.String({ minLength: 1 }), evidence_excerpt: Type.String({ minLength: 1 }),
  }, { additionalProperties: false }), { minItems: 1, maxItems: 64 }),
  claims: Type.Array(Type.Object({
    claim: Type.String({ minLength: 1, maxLength: 2000 }),
    evidence_message_ids: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { maxItems: 64 })),
    entity_name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    entity_type: Type.Optional(Type.String({ minLength: 1, maxLength: 50 })),
    occurred_at: Type.Optional(Type.String({ maxLength: 40 })),
  }, { additionalProperties: false }), { minItems: 1, maxItems: 20 }),
  relationships: Type.Optional(Type.Array(Type.Object({
    from_entity_name: Type.String({ minLength: 1, maxLength: 200 }),
    from_entity_type: Type.Optional(Type.String({ minLength: 1, maxLength: 50 })),
    to_entity_name: Type.String({ minLength: 1, maxLength: 200 }),
    to_entity_type: Type.Optional(Type.String({ minLength: 1, maxLength: 50 })),
    relation: Type.String({ minLength: 1, maxLength: 100 }),
    evidence_message_ids: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { maxItems: 64 })),
  }, { additionalProperties: false }), { maxItems: 50 })),
}, { additionalProperties: false }), { maxItems: 64 });

const historyToolNames = new Set(['memory_history_next_request', 'memory_history_process_page']);
const baseToolPlugin = defineToolPlugin({
  id: 'dyno-memory',
  name: 'Dyno Memory',
  description: 'Owner-scoped memory graph tools.',
  configSchema,
  tools: (tool: (definition: any) => any) => [
    ...createMemoryToolSet(() => createMemoryDatabaseFromEnv(process.env), true).map((definition) => tool(definition as any)),
    // Static authoring metadata is required for manifest validation. These
    // placeholder factories are filtered from V1 registration below; the real
    // tools are registered once with contextVersion: 2.
    tool({ name: 'memory_history_next_request', label: 'Memory History Next Request',
      description: 'Return the next request for a configured source through native sessions_history.',
      parameters: Type.Object({ sessionKey: Type.String({ minLength: 1, maxLength: 300 }), mode: modeSchema, limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 64 })) }, { additionalProperties: false }),
      factory: () => null }),
    tool({ name: 'memory_history_process_page', label: 'Process Memory History Page',
      description: 'Validate and write one source-backed native history page with exact checkpoint acknowledgements.',
      parameters: Type.Object({ historyPage: historyPageSchema, historyRequest: historyRequestSchema, extractions: extractionSchema, mode: modeSchema, dryRun: Type.Optional(Type.Boolean()) }, { additionalProperties: false }),
      factory: () => null }),
  ],
});

function approvedSources(value: unknown): Array<{ sessionKey: string; sessionId: string }> {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 10) throw new Error('historyImportSources must be an array of at most 10 reviewed sessions');
  const seen = new Set<string>();
  return value.map((raw) => {
    if (!raw || typeof raw.sessionKey !== 'string' || !raw.sessionKey.trim() || typeof raw.sessionId !== 'string' || !/^[a-f0-9-]{36}$/i.test(raw.sessionId)) throw new Error('each history source needs a session key and transcript UUID');
    if (seen.has(raw.sessionKey)) throw new Error('duplicate history source session key');
    seen.add(raw.sessionKey);
    return { sessionKey: raw.sessionKey, sessionId: raw.sessionId };
  });
}

const registerStaticTools = baseToolPlugin.register.bind(baseToolPlugin);
(baseToolPlugin as any).register = (api: any) => {
    // Keep the existing generated tool-plugin surface and add the V2-only
    // history writer separately so its effects have admitted authority guards.
    const metadataOnlyApi = new Proxy(api, {
      get(target, property) {
        if (property === 'registerTool') return (registration: any, options: any) => {
          const names = options?.names ?? (options?.name ? [options.name] : registration?.name ? [registration.name] : []);
          if (names.some((name: string) => historyToolNames.has(name))) return;
          return target.registerTool(registration, options);
        };
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    registerStaticTools(metadataOnlyApi);
    const sources = approvedSources(api.pluginConfig?.historyImportSources);
    api.registerTool({
      contextVersion: 2,
      create: (toolContext: any) => {
        if (toolContext.memoryAudience?.kind !== 'owner-private' || !sources.length || typeof toolContext.assertMemoryAudienceCurrent !== 'function') return null;
        const assertCurrent = (signal?: AbortSignal) => {
          signal?.throwIfAborted();
          toolContext.assertInvocationCurrent();
          toolContext.assertMemoryAudienceCurrent();
        };
        const checkpointStore = createFileCheckpointStore();
        return [
          {
            name: 'memory_history_next_request', label: 'Memory History Next Request',
            description: 'For a configured owner-approved source only: read its private checkpoint and return the exact next native sessions_history request. Call this before fetching each page.',
            parameters: Type.Object({
              sessionKey: Type.String({ minLength: 1, maxLength: 300 }), mode: modeSchema,
              limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 64 })),
            }, { additionalProperties: false }),
            async execute(_callId: string, input: any, signal?: AbortSignal) {
              const source = sources.find((item) => item.sessionKey === input.sessionKey);
              if (!source) throw new Error('session is not in the explicit historyImportSources allowlist');
              assertCurrent(signal);
              const result = await resolveGatewayHistoryRequest({
                sessionKey: source.sessionKey, mode: input.mode, limit: input.limit, transcriptSessionId: source.sessionId,
                loadCheckpoint: checkpointStore.load.bind(checkpointStore),
              });
              assertCurrent(signal);
              return textResult({ complete: result.complete, request: result.request });
            },
          },
          {
            name: 'memory_history_process_page', label: 'Process Memory History Page',
            description: 'Validate one complete native sessions_history page and current-model extraction against owner-authored evidence, write through the fixed-owner memory RPCs, and checkpoint only after exact acknowledgements. Use dryRun=true for a no-write preview.',
            parameters: Type.Object({
              historyPage: historyPageSchema, historyRequest: historyRequestSchema,
              extractions: extractionSchema, mode: modeSchema, dryRun: Type.Optional(Type.Boolean()),
            }, { additionalProperties: false }),
            async execute(_callId: string, input: any, signal?: AbortSignal) {
              assertCurrent(signal);
              const checkpointStore = createFileCheckpointStore();
              const writer = async (batch: any) => {
                assertCurrent(signal);
                return bindMemoryRpcWriter(createMemoryDatabaseFromEnv(process.env), () => assertCurrent(signal))(batch);
              };
              const result = await processGatewayHistoryPage({
                historyPage: input.historyPage, historyRequest: input.historyRequest, extractions: input.extractions,
                mode: input.mode, approvedSources: sources, dryRun: input.dryRun === true,
                assertCurrent: () => assertCurrent(signal), beforeEffect: () => assertCurrent(signal),
                loadCheckpoint: checkpointStore.load.bind(checkpointStore),
                saveCheckpoint: checkpointStore.save.bind(checkpointStore), writeBatch: writer,
              });
              assertCurrent(signal);
              return textResult(result);
            },
          },
        ];
      },
    }, {
      names: ['memory_history_next_request', 'memory_history_process_page'],
      promptGuidance: [
        'History import is available only for configured sources in an owner-private session. Call memory_history_next_request, then native sessions_history with its exact request and conversationOnly=true. Review the bounded page with the current agent model and call memory_history_process_page with the page, exact request, and extraction JSON. Return [] when there is no durable owner-backed memory. Never use assistant text as evidence; every citation must be an exact excerpt from a verified owner-authored user message. Do not fetch or write any unlisted source. Do not create or change schedules.',
        ...extractionContract.shared_rules,
        JSON.stringify(extractionContract.history_output_contract),
      ].join('\n'),
    });
};

export default baseToolPlugin;
