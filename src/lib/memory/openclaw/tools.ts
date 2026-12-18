export interface MemoryReader {
  recent(limit?: number): Promise<unknown>;
  search(query: string, limit?: number): Promise<unknown>;
}

export interface MemoryWriter {
  write(input: unknown): Promise<unknown>;
  preflightRelationships?(): Promise<void>;
  writeRelationships?(sourceType: string, sourceKey: string, edges: Array<Record<string, string | number>>): Promise<unknown>;
}

function boundedLimit(value: unknown): number {
  if (value === undefined) return 20;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('limit must be a finite number.');
  return Math.max(1, Math.min(50, Math.floor(value)));
}

/** Host-neutral handlers for an OpenClaw MCP server/plugin to expose. */
export function createMemoryTools(reader: MemoryReader) {
  return {
    memory_recent: async (input: { limit?: unknown } = {}) => reader.recent(boundedLimit(input.limit)),
    memory_search: async (input: { query?: unknown; limit?: unknown } = {}) => {
      if (typeof input.query !== 'string' || !input.query.trim() || input.query.length > 500) {
        throw new Error('query must be a non-empty string of at most 500 characters.');
      }
      return reader.search(input.query.trim(), boundedLimit(input.limit));
    },
  };
}

/** Validated write tool; authorization and user scoping remain the writer's job. */
export function createMemoryWriteTool(writer: MemoryWriter) {
  return {
    memory_write: async (input: { source_type?: unknown; source_key?: unknown; title?: unknown; excerpt?: unknown; occurred_at?: unknown; claims?: unknown; relationships?: unknown } = {}) => {
      const text = (value: unknown, field: string, max: number, optional = false): string | undefined => {
        if (value === undefined && optional) return undefined;
        if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${field} must be a non-empty string of at most ${max} characters.`);
        return value.trim();
      };
      const source_type = input.source_type;
      if (!['conversation', 'journal', 'note', 'import', 'manual'].includes(source_type as string)) throw new Error('Invalid source_type.');
      const source_key = text(input.source_key, 'source_key', 300)!;
      const title = text(input.title, 'title', 300)!;
      const excerpt = text(input.excerpt, 'excerpt', 10000, true);
      let occurred_at: string | undefined;
      if (input.occurred_at !== undefined) {
        occurred_at = text(input.occurred_at, 'occurred_at', 40);
        if (!occurred_at || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(occurred_at) || Number.isNaN(Date.parse(occurred_at))) throw new Error('occurred_at must be an ISO date or timestamp with timezone.');
      }
      if (!Array.isArray(input.claims) || input.claims.length < 1 || input.claims.length > 20) throw new Error('claims must contain between 1 and 20 items.');
      const claims = input.claims.map((raw, index) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Claim ${index + 1} must be an object.`);
        const c = raw as Record<string, unknown>;
        const claim = text(c.claim, `claims[${index}].claim`, 2000)!;
        const entity_name = text(c.entity_name, `claims[${index}].entity_name`, 200, true);
        const entity_type = c.entity_type === undefined ? undefined : text(c.entity_type, `claims[${index}].entity_type`, 50);
        const claim_date = c.occurred_at === undefined ? undefined : text(c.occurred_at, `claims[${index}].occurred_at`, 40);
        if (claim_date && (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(claim_date) || Number.isNaN(Date.parse(claim_date)))) throw new Error(`claims[${index}].occurred_at must be an ISO date or timestamp with timezone.`);
        return { claim, ...(entity_name ? { entity_name } : {}), ...(entity_type ? { entity_type } : {}), ...(claim_date ? { occurred_at: claim_date } : {}) };
      });
      if (input.relationships !== undefined && (!Array.isArray(input.relationships) || input.relationships.length > 50)) throw new Error('relationships must contain at most 50 items.');
      const edges = ((input.relationships ?? []) as unknown[]).map((raw, index) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Relationship ${index + 1} must be an object.`);
        const edge = raw as Record<string, unknown>;
        const result: Record<string, string | number> = {
          from_entity_name: text(edge.from_entity_name, `relationships[${index}].from_entity_name`, 200)!,
          from_entity_type: edge.from_entity_type === undefined ? 'topic' : text(edge.from_entity_type, `relationships[${index}].from_entity_type`, 50)!,
          to_entity_name: text(edge.to_entity_name, `relationships[${index}].to_entity_name`, 200)!,
          to_entity_type: edge.to_entity_type === undefined ? 'topic' : text(edge.to_entity_type, `relationships[${index}].to_entity_type`, 50)!,
          relation: text(edge.relation, `relationships[${index}].relation`, 100)!,
        };
        if (edge.confidence !== undefined) {
          if (typeof edge.confidence !== 'number' || !Number.isFinite(edge.confidence) || edge.confidence < 0 || edge.confidence > 1) {
            throw new Error(`relationships[${index}].confidence must be a number between 0 and 1.`);
          }
          result.confidence = edge.confidence;
        }
        if (edge.claim_index !== undefined) {
          result.claim_index = text(edge.claim_index, `relationships[${index}].claim_index`, 200)!;
        }
        return result;
      });
      if (edges.length) {
        const preflight = writer.preflightRelationships;
        const writeRelationships = writer.writeRelationships;
        if (!writeRelationships || !preflight) throw new Error('Relationship writer cannot be verified; no claims were saved.');
        await preflight();
      }
      const result = await writer.write({ source_type, source_key, title, ...(excerpt ? { excerpt } : {}), ...(occurred_at ? { occurred_at } : {}), claims });
      if (edges.length) {
        await writer.writeRelationships!(source_type as string, source_key, edges);
      }
      return result;
    },
  };
}
