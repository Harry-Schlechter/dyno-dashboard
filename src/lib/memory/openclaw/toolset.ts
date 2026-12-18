import { Type } from '@sinclair/typebox';
import { createMemoryTools, createMemoryWriteTool, MemoryReader, MemoryWriter } from './tools';
import { buildAutoCaptureContext } from './autoCapture';

type Database = MemoryReader & MemoryWriter;
const text = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v) }] });
const limit = Type.Optional(Type.Integer({ minimum: 1, maximum: 50 }));

/** SDK-independent tool definitions. DB construction is lazy: nothing happens until a tool executes. */
export function createMemoryToolSet(getDatabase: () => Database, enableAutoCapture = false) {
  let reader: ReturnType<typeof createMemoryTools> | undefined;
  let writer: ReturnType<typeof createMemoryWriteTool> | undefined;
  const read = () => (reader ??= createMemoryTools(getDatabase()));
  const write = () => (writer ??= createMemoryWriteTool(getDatabase()));
  const definitions: any[] = [
    { name: 'memory_recent', description: 'Read recent active memory claims.',
      parameters: Type.Object({ limit }, { additionalProperties: false }),
      execute: async (input: any) => text(await read().memory_recent(input)) },
    { name: 'memory_write', description: 'Save source-backed claims to the fixed-owner memory store.',
      parameters: Type.Object({
        source_type: Type.Union([Type.Literal('conversation'), Type.Literal('journal'), Type.Literal('note'), Type.Literal('import'), Type.Literal('manual')]),
        source_key: Type.String({ minLength: 1, maxLength: 300 }), title: Type.String({ minLength: 1, maxLength: 300 }),
        excerpt: Type.Optional(Type.String({ maxLength: 10000 })), occurred_at: Type.Optional(Type.String({ maxLength: 40 })),
        claims: Type.Array(Type.Object({ claim: Type.String({ minLength: 1, maxLength: 2000 }), entity_name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })), entity_type: Type.Optional(Type.String({ minLength: 1, maxLength: 50 })), occurred_at: Type.Optional(Type.String({ maxLength: 40 })) }, { additionalProperties: false }), { minItems: 1, maxItems: 20 }),
        relationships: Type.Optional(Type.Array(Type.Object({ from_entity_name: Type.String({ minLength: 1, maxLength: 200 }), from_entity_type: Type.Optional(Type.String({ minLength: 1, maxLength: 50 })), to_entity_name: Type.String({ minLength: 1, maxLength: 200 }), to_entity_type: Type.Optional(Type.String({ minLength: 1, maxLength: 50 })), relation: Type.String({ minLength: 1, maxLength: 100 }), confidence: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })), claim_index: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })) }, { additionalProperties: false }), { maxItems: 50 })),
      }, { additionalProperties: false }),
      execute: async (input: any) => text(await write().memory_write(input)) },
    { name: 'memory_search', description: 'Search active memory claims.',
      parameters: Type.Object({ query: Type.String({ minLength: 1, maxLength: 500 }), limit }, { additionalProperties: false }),
      execute: async (input: any) => text(await read().memory_search(input)) },
  ];
  if (enableAutoCapture) {
    let hookRegistered = false;
    const writeDefinition = definitions.find((definition) => definition.name === 'memory_write');
    const { execute, ...metadata } = writeDefinition;
    writeDefinition.execute = undefined;
    writeDefinition.factory = ({ api, config }: any) => {
      if (!hookRegistered) {
        hookRegistered = true;
        const allowedSessionKeys = config?.autoCaptureSessionKeys ?? [];
        if (allowedSessionKeys.length) api.on('before_prompt_build', (event: any, context: any) => {
          const prompt = buildAutoCaptureContext(context?.sessionKey, event?.currentUserMessageId, allowedSessionKeys);
          return prompt ? { appendSystemContext: prompt } : undefined;
        }, { eligibleTriggers: ['user'] });
      }
      // `factory`-registered tools are invoked with OpenClaw's lower-level
      // registerTool execute signature (toolCallId, input, signal, onUpdate),
      // not defineToolPlugin's (input, config, context) adapter used for
      // plain `execute` definitions -- so this must unwrap positionally itself.
      return { ...metadata, execute: async (_toolCallId: string, input: any) => execute(input) };
    };
  }
  return definitions;
}
