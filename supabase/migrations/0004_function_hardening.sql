-- Hardening from the Supabase security advisor.
-- 1. Pin search_path on functions that did not set it.
alter function public.handle_new_workspace_owner() set search_path = public;
alter function public.is_workspace_member(uuid) set search_path = public;
alter function public.compute_next_run_at(text, smallint, timestamptz) set search_path = public;
alter function public.plan_limit(text, text) set search_path = public;

-- 2. Trigger functions must not be callable over the REST API. Triggers still fire.
revoke execute on function public.handle_new_workspace_owner() from public, anon, authenticated;
revoke execute on function public.enforce_domain_limit() from public, anon, authenticated;
revoke execute on function public.enforce_journey_limit() from public, anon, authenticated;
revoke execute on function public.enforce_journey_domain_workspace() from public, anon, authenticated;

-- 3. RLS policies call is_workspace_member as the signed-in user, so authenticated keeps it; anon does not need it.
revoke execute on function public.is_workspace_member(uuid) from public, anon;
grant execute on function public.is_workspace_member(uuid) to authenticated;
