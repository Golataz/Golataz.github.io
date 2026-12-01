-- Phase 8 – Nachtrag: Rechte für den Server-Schlüssel (service_role) der Edge Function
-- Im SQL Editor ausführen (New query -> einfügen -> Run). Gefahrlos: kann mehrfach ausgeführt werden.
-- Der service_role-Schlüssel liegt nur auf dem Server (Edge Function), nie in der Website.

grant usage on schema public to service_role;

grant select, update on public.ea_settings to service_role;
grant select, insert, update on public.ea_matches to service_role;
grant select, insert, update on public.matches to service_role;

grant execute on function public.ea_apply_matches(jsonb) to service_role;
grant execute on function public.ea_record_sync(boolean, text, integer) to service_role;
