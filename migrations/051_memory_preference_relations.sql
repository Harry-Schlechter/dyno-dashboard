insert into memory_relation_types (code, inverse_code, is_symmetric, description, aliases)
values
  ('prefers', 'preferred_by', false, 'Person prefers/likes a thing, activity, or topic (strength via confidence 0-1)', array['likes', 'enjoys']),
  ('preferred_by', 'prefers', false, 'Thing is preferred/liked by a person', array[]::text[]),
  ('dislikes', 'disliked_by', false, 'Person dislikes a thing, activity, or topic (strength via confidence 0-1)', array['hates', 'avoids']),
  ('disliked_by', 'dislikes', false, 'Thing is disliked by a person', array[]::text[])
on conflict (code) do nothing;
