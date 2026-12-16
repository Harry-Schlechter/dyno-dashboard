-- Rename tv_checkins -> daily_checkins: this is no longer TV-driven (the TV
-- morning flow is being replaced by a generated artifact + conversational
-- check-ins), "daily" is the right prefix for what it actually is, and new
-- kinds like 'daily_goal_harry' / 'daily_goal_dyno' fit that naming.

ALTER TABLE public.tv_checkins RENAME TO daily_checkins;

ALTER TABLE public.daily_checkins RENAME CONSTRAINT tv_checkins_pkey TO daily_checkins_pkey;
ALTER TABLE public.daily_checkins RENAME CONSTRAINT tv_checkins_user_id_date_kind_key TO daily_checkins_user_id_date_kind_key;
ALTER TABLE public.daily_checkins RENAME CONSTRAINT tv_checkins_user_id_fkey TO daily_checkins_user_id_fkey;

ALTER POLICY "tv_checkins owner all" ON public.daily_checkins RENAME TO "daily_checkins owner all";
