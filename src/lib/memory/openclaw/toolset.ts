import { Type } from '@sinclair/typebox';
import { createMemoryTools, createMemoryWriteTool, MemoryReader, MemoryWriter } from './tools';

type Database = MemoryReader & MemoryWriter;
const text = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v) }] });
const limit = Type.Optional(Type.Integer({ minimum: 1, maximum: 50 }));

/** SDK-independent tool definitions. DB construction is lazy: nothing happens until a tool executes. */
export function createMemoryToolSet(getDatabase: () => Database) {
  let reader: ReturnType<typeof createMemoryTools> | undefined;
  let writer: ReturnType<typeof createMemoryWriteTool> | undefined;
  const read = () => (reader ??= createMemoryTools(getDatabase()));
  const write = () => (writer ??= createMemoryWriteTool(getDatabase()));
  return [
    { name: 'memory_recent', description: 'Read recent active memory claims.',
      parameters: Type.Object({ limit }, { additionalProperties: false }),
      execute: async (input: any) => text(await read().memory_recent(input)) },
    { name: 'memory_write', description: 'Save source-backed claims to the fixed-owner memory store.',
      parameters: Type.Object({
        source_type: Type.Union([Type.Literal('conversation'), Type.Literal('journal'), Type.Literal('note'), Type.Literal('import'), Type.Literal('manual')]),
        source_key: Type.String({ minLength: 1, maxLength: 300 }), title: Type.String({ minLength: 1, maxLength: 300 }),
        excerpt: Type.Optional(Type.String({ maxLength: 10000 })), occurred_at: Type.Optional(Type.String({ maxLength: 40 })),
        claims: Type.Array(Type.Object({ claim: Type.String({ minLength: 1, maxLength: 2000 }), entity_name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })), entity_type: Type.Optional(Type.String({ minLength: 1, maxLength: 50 })), occurred_at: Type.Optional(Type.String({ maxLength: 40 })) }, { additionalProperties: false }), { minItems: 1, maxItems: 20 }),
      }, { additionalProperties: false }),
      execute: async (input: any) => text(await write().memory_write(input)) },
    { name: 'memory_search', description: 'Search active memory claims.',
      parameters: Type.Object({ query: Type.String({ minLength: 1, maxLength: 500 }), limit }, { additionalProperties: false }),
      execute: async (input: any) => text(await read().memory_search(input)) },
  ];
}
