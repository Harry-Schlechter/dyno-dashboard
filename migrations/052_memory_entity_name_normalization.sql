-- Entity name matching only used lower(btrim(name)), so punctuation variants
-- (curly vs straight apostrophes, stray hyphens, etc.) created duplicate
-- entities instead of resolving to the same one. This adds a normalization
-- function that strips punctuation and collapses whitespace in addition to
-- lowercasing, and uses it everywhere entity names are matched. Display
-- names (memory_entities.name, memory_entity_aliases.alias) are untouched --
-- this only changes how two names are compared for sameness.

create or replace function public.memory_normalize_entity_key(p_name text)
returns text
language sql
immutable
set search_path to 'pg_catalog', 'pg_temp'
as $function$
  select nullif(btrim(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', ' ', 'g')), '')
$function$;

-- memory_entity_aliases.alias_norm was a generated column pinned to
-- lower(btrim(alias)); swap its generation expression for the new function.
alter table public.memory_entity_aliases
  drop column alias_norm;

alter table public.memory_entity_aliases
  add column alias_norm text generated always as (public.memory_normalize_entity_key(alias)) stored;

-- Recreate the index/constraint that depended on alias_norm (dropped automatically with the column).
create unique index if not exists memory_entity_aliases_user_id_entity_id_alias_norm_key
  on public.memory_entity_aliases (user_id, entity_id, alias_norm);
create index if not exists memory_entity_aliases_lookup
  on public.memory_entity_aliases (user_id, alias_norm);

create or replace function public.memory_resolve_entity(p_name text, p_type text default null::text)
returns table(entity_id uuid, name text, entity_type text, match_kind text)
language sql
stable security definer
set search_path to 'pg_catalog', 'pg_temp'
as $function$
  with hits as (
    select e.id as src_id, 'exact'::text as kind, 1 as pri
      from public.memory_entities e
     where e.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid
       and public.memory_normalize_entity_key(e.name) = public.memory_normalize_entity_key(p_name)
       and (p_type is null or e.entity_type = p_type)
    union all
    select a.entity_id, 'alias', 2
      from public.memory_entity_aliases a
      join public.memory_entities e0 on e0.user_id = a.user_id and e0.id = a.entity_id
     where a.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid
       and a.alias_norm = public.memory_normalize_entity_key(p_name) and (p_type is null or e0.entity_type = p_type)
  ), final as (
    select distinct on (f.id) f.id, f.name, f.entity_type, h.kind, h.pri, f.created_at
      from hits h
      join public.memory_entities s on s.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid and s.id = h.src_id
      join public.memory_entities f on f.user_id = s.user_id and f.id = coalesce(s.canonical_id, s.id) and f.status = 'active'
     order by f.id, h.pri
  )
  select id, name, entity_type, kind from final order by pri, created_at
$function$;
