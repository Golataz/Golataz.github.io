-- =====================================================================
-- Alle Lieben Tom – Phase 3: Aufstellung
-- Im Supabase-Dashboard: SQL Editor -> New query -> einfügen -> Run.
-- Voraussetzung: 01_phase1_schema.sql und 02_phase2_players.sql sind ausgeführt.
-- =====================================================================

-- 1) Einstellungen der aktuellen Aufstellung: genau eine Zeile (id = 1)
--    "version" zählt bei jedem Speichern hoch. Daran erkennen wir,
--    ob zwei Trainer gleichzeitig am selben Stand arbeiten (Konflikterkennung).
create table public.lineup_settings (
  id         smallint primary key default 1 check (id = 1),
  formation  text not null default '4-3-3'
             check (formation in ('4-3-3', '4-2-3-1', '4-4-2', '4-2-1-3')),
  version    integer not null default 1,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.lineup_settings (id) values (1);

-- 2) Die Startelf: Platz (0-10) -> Spieler.
--    Wer hier nicht steht, sitzt automatisch auf der Ersatzbank.
--    Ein Spieler kann nur einen Platz belegen (unique), und wird er aus dem Kader gelöscht,
--    verschwindet er automatisch auch aus der Aufstellung (on delete cascade).
create table public.lineup_entries (
  slot      smallint primary key check (slot between 0 and 10),
  player_id uuid not null unique references public.players (id) on delete cascade
);

-- 3) Row Level Security: lesen darf jeder, direkt schreiben darf niemand.
--    Geschrieben wird nur über die Funktion save_lineup (siehe unten).
alter table public.lineup_settings enable row level security;
alter table public.lineup_entries  enable row level security;

revoke all on public.lineup_settings from anon, authenticated;
revoke all on public.lineup_entries  from anon, authenticated;
grant select on public.lineup_settings to anon, authenticated;
grant select on public.lineup_entries  to anon, authenticated;

create policy "lineup_settings: alle dürfen lesen"
  on public.lineup_settings for select to anon, authenticated using (true);

create policy "lineup_entries: alle dürfen lesen"
  on public.lineup_entries for select to anon, authenticated using (true);

-- 4) Speichern in einem Schritt (alles oder nichts):
--    - nur Admin und Trainer
--    - nur wenn die Version noch die ist, die der Trainer beim Laden gesehen hat
--    - ersetzt Formation und die komplette Startelf und erhöht die Version
create or replace function public.save_lineup(
  p_expected_version integer,
  p_formation        text,
  p_entries          jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_version integer;
begin
  if not public.has_any_role(array['admin','trainer']::public.app_role[]) then
    raise exception 'Keine Berechtigung' using errcode = '42501';
  end if;

  if p_formation not in ('4-3-3', '4-2-3-1', '4-4-2', '4-2-1-3') then
    raise exception 'Unbekannte Formation';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 11 then
    raise exception 'Ungültige Aufstellung';
  end if;

  -- Zeile sperren und prüfen, ob noch dieselbe Version vorliegt
  perform 1 from public.lineup_settings
   where id = 1 and version = p_expected_version
   for update;
  if not found then
    raise exception 'LINEUP_CONFLICT';
  end if;

  delete from public.lineup_entries where slot >= 0;

  insert into public.lineup_entries (slot, player_id)
  select (e ->> 'slot')::smallint, (e ->> 'player_id')::uuid
  from jsonb_array_elements(p_entries) as e;

  update public.lineup_settings
     set formation = p_formation,
         version = version + 1,
         updated_by = auth.uid(),
         updated_at = now()
   where id = 1
  returning version into v_new_version;

  return v_new_version;
end;
$$;

-- Nur eingeloggte Nutzer dürfen die Funktion aufrufen (die Rollenprüfung steckt in der Funktion)
revoke all on function public.save_lineup(integer, text, jsonb) from public, anon;
grant execute on function public.save_lineup(integer, text, jsonb) to authenticated;
