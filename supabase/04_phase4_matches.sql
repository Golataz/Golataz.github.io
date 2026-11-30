-- =====================================================================
-- Alle Lieben Tom – Phase 4: Ergebnisse, Spielberichte, Spielerleistungen
-- Im Supabase-Dashboard: SQL Editor -> New query -> einfügen -> Run.
-- Voraussetzung: Phase 1 bis 3 sind ausgeführt (genutzt werden has_any_role,
-- set_updated_at und die Tabelle players).
-- =====================================================================

-- 1) Spiele
create table public.matches (
  id              uuid primary key default gen_random_uuid(),
  played_at       timestamptz not null,                          -- Datum und Uhrzeit
  opponent        text not null check (char_length(btrim(opponent)) between 1 and 60),
  is_home         boolean not null default true,                 -- true = Heimspiel, false = Auswärtsspiel
  competition     text check (competition is null or char_length(competition) <= 60),
  status          text not null default 'planned' check (status in ('planned', 'completed')),
  goals_for       smallint check (goals_for between 0 and 99),       -- eigene Tore
  goals_against   smallint check (goals_against between 0 and 99),   -- Tore des Gegners
  report          text check (report is null or char_length(report) <= 10000),
  man_of_match_id uuid references public.players (id) on delete set null,  -- genau ein Spieler des Spiels (oder keiner)
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- Abgeschlossene Spiele brauchen ein Ergebnis
  constraint matches_completed_has_score
    check (status = 'planned' or (goals_for is not null and goals_against is not null)),
  -- Bericht und Spieler des Spiels gibt es nur bei abgeschlossenen Spielen
  constraint matches_planned_has_no_result
    check (status = 'completed' or (report is null and man_of_match_id is null))
);

create index matches_played_at_idx on public.matches (played_at desc);
create index matches_man_of_match_idx on public.matches (man_of_match_id) where man_of_match_id is not null;

create trigger matches_set_updated_at
  before update on public.matches
  for each row execute function public.set_updated_at();

-- 2) Spielerleistungen: eine Zeile pro Spieler und Spiel.
--    Der zusammengesetzte Primärschlüssel verhindert, dass ein Spieler in einem Spiel doppelt vorkommt.
--    Auch Spieler ohne Tore/Karten bekommen eine Zeile (alle Werte 0) -> daraus lassen sich später Einsätze zählen.
create table public.match_player_stats (
  match_id     uuid not null references public.matches (id) on delete cascade,
  player_id    uuid not null references public.players (id) on delete cascade,
  goals        smallint not null default 0 check (goals between 0 and 99),
  assists      smallint not null default 0 check (assists between 0 and 99),
  yellow_cards smallint not null default 0 check (yellow_cards between 0 and 2),
  red_cards    smallint not null default 0 check (red_cards between 0 and 1),
  fouls        smallint not null default 0 check (fouls between 0 and 99),
  primary key (match_id, player_id)
);

-- Für die Statistiken in Phase 5: schnell alle Zeilen eines Spielers finden
create index match_player_stats_player_idx on public.match_player_stats (player_id);

-- 3) Row Level Security: lesen darf jeder; Löschen von Spielen nur Admin/Trainer;
--    Anlegen und Ändern läuft ausschließlich über die Funktion save_match (unten).
alter table public.matches            enable row level security;
alter table public.match_player_stats enable row level security;

revoke all on public.matches            from anon, authenticated;
revoke all on public.match_player_stats from anon, authenticated;

grant select on public.matches            to anon, authenticated;
grant select on public.match_player_stats to anon, authenticated;
grant delete on public.matches            to authenticated;

create policy "matches: alle dürfen lesen"
  on public.matches for select to anon, authenticated using (true);

create policy "matches: nur Admin und Trainer löschen"
  on public.matches for delete to authenticated
  using (public.has_any_role(array['admin','trainer']::public.app_role[]));

create policy "match_player_stats: alle dürfen lesen"
  on public.match_player_stats for select to anon, authenticated using (true);

-- 4) Speichern in einem Schritt (alles oder nichts): Spiel + alle Spielerleistungen.
--    p_match_id = null legt ein neues Spiel an, sonst wird das Spiel geändert.
--    p_stats ersetzt die komplette Liste der Spielerleistungen dieses Spiels.
create or replace function public.save_match(
  p_match_id uuid,
  p_match    jsonb,
  p_stats    jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id        uuid;
  v_status    text := p_match ->> 'status';
  v_completed boolean;
  v_gf        smallint;
  v_ga        smallint;
  v_report    text;
  v_motm      uuid;
  v_stats     jsonb := coalesce(p_stats, '[]'::jsonb);
begin
  if not public.has_any_role(array['admin','trainer']::public.app_role[]) then
    raise exception 'Keine Berechtigung' using errcode = '42501';
  end if;

  if p_match is null or jsonb_typeof(p_match) <> 'object' then
    raise exception 'Ungültige Spieldaten';
  end if;
  if v_status is null or v_status not in ('planned', 'completed') then
    raise exception 'Ungültiger Spielstatus';
  end if;
  if jsonb_typeof(v_stats) <> 'array' or jsonb_array_length(v_stats) > 40 then
    raise exception 'Ungültige Spielerleistungen';
  end if;

  v_completed := (v_status = 'completed');

  if not v_completed and jsonb_array_length(v_stats) > 0 then
    raise exception 'Spielerleistungen gibt es nur bei abgeschlossenen Spielen';
  end if;

  -- Ergebnis, Bericht und Spieler des Spiels gelten nur bei abgeschlossenen Spielen
  if v_completed then
    v_gf     := (p_match ->> 'goals_for')::smallint;
    v_ga     := (p_match ->> 'goals_against')::smallint;
    v_report := nullif(btrim(coalesce(p_match ->> 'report', '')), '');
    v_motm   := nullif(p_match ->> 'man_of_match_id', '')::uuid;
  end if;

  if p_match_id is null then
    insert into public.matches
      (played_at, opponent, is_home, competition, status, goals_for, goals_against, report, man_of_match_id, created_by)
    values (
      (p_match ->> 'played_at')::timestamptz,
      btrim(p_match ->> 'opponent'),
      coalesce((p_match ->> 'is_home')::boolean, true),
      nullif(btrim(coalesce(p_match ->> 'competition', '')), ''),
      v_status, v_gf, v_ga, v_report, v_motm,
      auth.uid()
    )
    returning id into v_id;
  else
    update public.matches set
      played_at       = (p_match ->> 'played_at')::timestamptz,
      opponent        = btrim(p_match ->> 'opponent'),
      is_home         = coalesce((p_match ->> 'is_home')::boolean, true),
      competition     = nullif(btrim(coalesce(p_match ->> 'competition', '')), ''),
      status          = v_status,
      goals_for       = v_gf,
      goals_against   = v_ga,
      report          = v_report,
      man_of_match_id = v_motm
    where id = p_match_id
    returning id into v_id;

    if v_id is null then
      raise exception 'Spiel nicht gefunden' using errcode = 'P0002';
    end if;
  end if;

  delete from public.match_player_stats where match_id = v_id;

  insert into public.match_player_stats (match_id, player_id, goals, assists, yellow_cards, red_cards, fouls)
  select v_id,
         (s ->> 'player_id')::uuid,
         coalesce((s ->> 'goals')::smallint, 0),
         coalesce((s ->> 'assists')::smallint, 0),
         coalesce((s ->> 'yellow_cards')::smallint, 0),
         coalesce((s ->> 'red_cards')::smallint, 0),
         coalesce((s ->> 'fouls')::smallint, 0)
  from jsonb_array_elements(v_stats) as s;

  return v_id;
end;
$$;

revoke all on function public.save_match(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_match(uuid, jsonb, jsonb) to authenticated;
