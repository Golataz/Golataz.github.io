-- =====================================================================
-- Alle Lieben Tom – Phase 6: Taktikboard (eigene Szenarien)
-- Im Supabase-Dashboard: SQL Editor -> New query -> einfügen -> Run.
-- Voraussetzung: Phase 1 bis 5 (genutzt werden has_any_role und set_updated_at).
-- Die Vorlagen (Ecke, Freistoß, ...) liegen lokal im Code und brauchen keine Tabelle.
-- =====================================================================

create table public.tactic_scenarios (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  category    text not null check (category in
                ('corner', 'free_kick', 'throw_in', 'goal_kick', 'kick_off', 'counter', 'pressing', 'custom')),
  description text check (description is null or char_length(description) <= 1000),

  -- Spielerpositionen und Laufwege als JSON. Alle Koordinaten sind Anteile von 0 bis 1
  -- relativ zum Spielfeld (nicht in Pixeln), damit sie auf jedem Bildschirm passen.
  -- Aufbau: { "v": 1, "view": "full|attack", "players": [...], "arrows": [...] }
  data        jsonb not null,

  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  -- Grobe Formprüfung, damit niemand beliebig große oder kaputte Daten ablegen kann
  constraint tactic_scenarios_data_shape check (
    jsonb_typeof(data) = 'object'
    and coalesce(jsonb_typeof(data -> 'players'), '') = 'array'
    and coalesce(jsonb_typeof(data -> 'arrows'), '') = 'array'
    and jsonb_array_length(data -> 'players') <= 30
    and jsonb_array_length(data -> 'arrows') <= 60
    and octet_length(data::text) <= 100000
  )
);

create index tactic_scenarios_category_idx on public.tactic_scenarios (category, updated_at desc);

create trigger tactic_scenarios_set_updated_at
  before update on public.tactic_scenarios
  for each row execute function public.set_updated_at();

-- Row Level Security: ansehen darf jeder, ändern nur Admin und Trainer
alter table public.tactic_scenarios enable row level security;

revoke all on public.tactic_scenarios from anon, authenticated;
grant select on public.tactic_scenarios to anon, authenticated;
grant insert (name, category, description, data) on public.tactic_scenarios to authenticated;
grant update (name, category, description, data) on public.tactic_scenarios to authenticated;
grant delete on public.tactic_scenarios to authenticated;

create policy "tactic_scenarios: alle dürfen ansehen"
  on public.tactic_scenarios for select to anon, authenticated using (true);

create policy "tactic_scenarios: nur Admin und Trainer erstellen"
  on public.tactic_scenarios for insert to authenticated
  with check (public.has_any_role(array['admin','trainer']::public.app_role[]));

create policy "tactic_scenarios: nur Admin und Trainer ändern"
  on public.tactic_scenarios for update to authenticated
  using      (public.has_any_role(array['admin','trainer']::public.app_role[]))
  with check (public.has_any_role(array['admin','trainer']::public.app_role[]));

create policy "tactic_scenarios: nur Admin und Trainer löschen"
  on public.tactic_scenarios for delete to authenticated
  using (public.has_any_role(array['admin','trainer']::public.app_role[]));
