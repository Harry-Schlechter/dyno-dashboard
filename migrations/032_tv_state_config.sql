-- TV config (weather location etc.) lives next to the scene state so the agent can change it
-- ("I'm in Boston this week") without a deploy. Default: Morris Park, Bronx NY.
ALTER TABLE tv_state
  ADD COLUMN IF NOT EXISTS config jsonb NOT NULL DEFAULT
    '{"location":{"name":"Morris Park, Bronx","lat":40.8537,"lon":-73.8567}}'::jsonb;
