-- =====================================================================
-- Alle Lieben Tom – Phase 8: Ausgangswerte (Verein + Spieler) und EA-Synchronisation
-- Im Supabase-Dashboard: SQL Editor -> New query -> einfügen -> Run.
-- Voraussetzung: Phase 1 bis 7. Bestehende Tabellen (auch matches) werden NICHT verändert.
-- =====================================================================

-- Gemeinsame Hilfsfunktion: setzt Änderungszeit und Bearbeiter automatisch
create or replace function public.baseline_touch()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 1) Ausgangswerte des Vereins (genau eine Zeile)
--    Alle Zahlen sind "integer" ohne künstliche Obergrenze. Die Tordifferenz wird nicht gespeichert,
--    sondern in der Website aus Toren und Gegentoren berechnet.
--    counts_from = ab diesem Zeitpunkt zählen Spiele aus der Spieleverwaltung zusätzlich.
--    Spiele davor stecken schon in den Ausgangswerten und werden NICHT noch einmal gezählt.
-- ---------------------------------------------------------------------
create table public.club_stats_baseline (
  id            integer primary key default 1 check (id = 1),
  games         integer not null default 0 check (games >= 0),
  wins          integer not null default 0 check (wins >= 0),
  draws         integer not null default 0 check (draws >= 0),
  losses        integer not null default 0 check (losses >= 0),
  goals_for     integer not null default 0 check (goals_for >= 0),
  goals_against integer not null default 0 check (goals_against >= 0),
  counts_from   timestamptz not null default now(),
  updated_by    uuid references auth.users (id) on delete set null,
  updated_at    timestamptz not null default now(),
  -- Eingabefehler verhindern: Spiele müssen Siege + Unentschieden + Niederlagen ergeben
  constraint club_baseline_games_sum check (games = wins + draws + losses)
);

create trigger club_stats_baseline_touch
  before insert or update on public.club_stats_baseline
  for each row execute function public.baseline_touch();

-- ---------------------------------------------------------------------
-- 2) Ausgangswerte pro Spieler (eine Zeile je Spieler)
--    Gibt es für einen Spieler keine Zeile, zählen einfach alle seine Spiele.
-- ---------------------------------------------------------------------
create table public.player_stats_baseline (
  player_id    uuid primary key references public.players (id) on delete cascade,
  games        integer not null default 0 check (games >= 0),
  goals        integer not null default 0 check (goals >= 0),
  assists      integer not null default 0 check (assists >= 0),
  yellow_cards integer not null default 0 check (yellow_cards >= 0),
  red_cards    integer not null default 0 check (red_cards >= 0),
  fouls        integer not null default 0 check (fouls >= 0),
  motm         integer not null default 0 check (motm >= 0),     -- Spieler-des-Spiels-Auszeichnungen
  counts_from  timestamptz not null default now(),
  updated_by   uuid references auth.users (id) on delete set null,
  updated_at   timestamptz not null default now()
);

create trigger player_stats_baseline_touch
  before insert or update on public.player_stats_baseline
  for each row execute function public.baseline_touch();

alter table public.club_stats_baseline   enable row level security;
alter table public.player_stats_baseline enable row level security;
revoke all on public.club_stats_baseline, public.player_stats_baseline from anon, authenticated;

grant select on public.club_stats_baseline, public.player_stats_baseline to anon, authenticated;
grant insert (id, games, wins, draws, losses, goals_for, goals_against, counts_from) on public.club_stats_baseline to authenticated;
grant update (id, games, wins, draws, losses, goals_for, goals_against, counts_from) on public.club_stats_baseline to authenticated;
grant delete on public.club_stats_baseline to authenticated;
grant insert (player_id, games, goals, assists, yellow_cards, red_cards, fouls, motm, counts_from) on public.player_stats_baseline to authenticated;
grant update (player_id, games, goals, assists, yellow_cards, red_cards, fouls, motm, counts_from) on public.player_stats_baseline to authenticated;
grant delete on public.player_stats_baseline to authenticated;

create policy "club_baseline: alle dürfen lesen" on public.club_stats_baseline for select to anon, authenticated using (true);
create policy "club_baseline: nur Admin erstellt" on public.club_stats_baseline for insert to authenticated with check (public.has_role('admin'));
create policy "club_baseline: nur Admin ändert" on public.club_stats_baseline for update to authenticated using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "club_baseline: nur Admin löscht" on public.club_stats_baseline for delete to authenticated using (public.has_role('admin'));

create policy "player_baseline: alle dürfen lesen" on public.player_stats_baseline for select to anon, authenticated using (true);
create policy "player_baseline: nur Admin erstellt" on public.player_stats_baseline for insert to authenticated with check (public.has_role('admin'));
create policy "player_baseline: nur Admin ändert" on public.player_stats_baseline for update to authenticated using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "player_baseline: nur Admin löscht" on public.player_stats_baseline for delete to authenticated using (public.has_role('admin'));

-- ---------------------------------------------------------------------
-- 3) EA-Verbindung (eine Zeile). Hier stehen KEINE Zugangsdaten, nur öffentliche Angaben.
--    Die Status-Spalten schreibt nur die Edge Function (mit Service-Rechten auf dem Server).
-- ---------------------------------------------------------------------
create table public.ea_settings (
  id                   integer primary key default 1 check (id = 1),
  club_id              text check (club_id is null or club_id ~ '^[0-9]{1,20}$'),
  platform             text not null default 'common-gen5' check (platform in ('common-gen5', 'nx', 'common-gen4')),
  match_types          text[] not null default array['leagueMatch', 'playoffMatch']
                       check (cardinality(match_types) >= 1 and match_types <@ array['leagueMatch', 'playoffMatch', 'friendlyMatch']),
  enabled              boolean not null default false,
  last_attempt_at      timestamptz,
  last_success_at      timestamptz,
  last_error           text,
  consecutive_failures integer not null default 0,
  last_imported        integer not null default 0,
  updated_by           uuid references auth.users (id) on delete set null,
  updated_at           timestamptz not null default now()
);
insert into public.ea_settings (id) values (1) on conflict do nothing;

create trigger ea_settings_touch
  before update on public.ea_settings
  for each row execute function public.baseline_touch();

-- ---------------------------------------------------------------------
-- 4) Importierte EA-Spiele. ea_match_id ist eindeutig, damit nie ein Spiel doppelt angelegt wird.
--    match_id verweist auf unser Spiel in "matches" (importiert oder mit einem manuellen Spiel verknüpft).
--    Wird unser Spiel gelöscht, bleibt dieser Eintrag erhalten: so wird es nicht erneut importiert.
-- ---------------------------------------------------------------------
create table public.ea_matches (
  ea_match_id      text primary key,
  match_type       text not null check (match_type in ('leagueMatch', 'playoffMatch', 'friendlyMatch')),
  played_at        timestamptz not null,
  opponent_club_id text,
  opponent_name    text not null,
  goals_for        integer not null check (goals_for between 0 and 99),
  goals_against    integer not null check (goals_against between 0 and 99),
  match_id         uuid unique references public.matches (id) on delete set null,
  state            text not null check (state in ('imported', 'linked', 'review', 'ignored')),
  review_reason    text,
  raw              jsonb,
  imported_at      timestamptz not null default now()
);
create index ea_matches_state_idx on public.ea_matches (state, played_at desc);

alter table public.ea_settings enable row level security;
alter table public.ea_matches  enable row level security;
revoke all on public.ea_settings, public.ea_matches from anon, authenticated;

grant select on public.ea_settings to anon, authenticated;
grant update (club_id, platform, match_types, enabled) on public.ea_settings to authenticated;
grant select on public.ea_matches to authenticated;

create policy "ea_settings: alle dürfen lesen" on public.ea_settings for select to anon, authenticated using (true);
create policy "ea_settings: nur Admin ändert" on public.ea_settings for update to authenticated using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "ea_matches: Admin und Trainer lesen" on public.ea_matches for select to authenticated
  using (public.has_any_role(array['admin','trainer']::public.app_role[]));

-- ---------------------------------------------------------------------
-- 5) Import-Logik (läuft komplett in der Datenbank, alles oder nichts)
--    Eingabe: Liste von Spielen { ea_match_id, match_type, played_at, opponent_club_id, opponent_name,
--    goals_for, goals_against, raw }.
--    - bekannte EA-Spiele werden übersprungen (nie überschrieben)
--    - passt genau ein manuell eingetragenes Spiel (gleicher Gegner, höchstens 12 Stunden Abstand),
--      wird es verknüpft: ein geplantes Spiel bekommt das Ergebnis, ein abgeschlossenes bleibt unverändert
--      (Bericht und Spielerleistungen gehen nicht verloren)
--    - passt es nicht eindeutig oder mit anderem Ergebnis, landet es zur Prüfung bei den Admins
--    - sonst wird ein neues Spiel angelegt
-- ---------------------------------------------------------------------
create or replace function public.ea_apply_matches(p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  it         jsonb;
  v_id       text;
  v_type     text;
  v_at       timestamptz;
  v_opp      text;
  v_oppid    text;
  v_gf       integer;
  v_ga       integer;
  v_cands    uuid[];
  v_cand     public.matches;
  v_new      uuid;
  v_comp     text;
  n_imported integer := 0;
  n_linked   integer := 0;
  n_review   integer := 0;
  n_skipped  integer := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Ungültige Daten';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Zu viele Einträge auf einmal';
  end if;

  -- verhindert, dass zwei gleichzeitige Läufe dasselbe Spiel doppelt anlegen
  perform pg_advisory_xact_lock(80008);

  for it in select * from jsonb_array_elements(p_items) loop
    v_id    := nullif(btrim(it ->> 'ea_match_id'), '');
    v_type  := it ->> 'match_type';
    v_at    := (it ->> 'played_at')::timestamptz;
    v_opp   := left(coalesce(nullif(btrim(it ->> 'opponent_name'), ''), 'Unbekannt'), 60);
    v_oppid := nullif(btrim(it ->> 'opponent_club_id'), '');
    v_gf    := (it ->> 'goals_for')::integer;
    v_ga    := (it ->> 'goals_against')::integer;

    if v_id is null or v_type is null or v_type not in ('leagueMatch', 'playoffMatch', 'friendlyMatch')
       or v_at is null or v_gf is null or v_ga is null
       or v_gf not between 0 and 99 or v_ga not between 0 and 99 then
      raise exception 'Ungültiger EA-Spieleintrag';
    end if;

    if exists (select 1 from public.ea_matches where ea_match_id = v_id) then
      n_skipped := n_skipped + 1;
      continue;
    end if;

    v_comp := case v_type
      when 'leagueMatch' then 'Pro Clubs Liga'
      when 'playoffMatch' then 'Pro Clubs Playoff'
      else 'Pro Clubs Freundschaftsspiel' end;

    select array_agg(m.id) into v_cands
    from public.matches m
    where not exists (select 1 from public.ea_matches e where e.match_id = m.id)
      and lower(btrim(m.opponent)) = lower(v_opp)
      and abs(extract(epoch from (m.played_at - v_at))) <= 43200;

    if coalesce(cardinality(v_cands), 0) = 1 then
      select * into v_cand from public.matches where id = v_cands[1];
      if v_cand.status = 'planned' then
        update public.matches set status = 'completed', goals_for = v_gf, goals_against = v_ga where id = v_cand.id;
        insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, goals_for, goals_against, match_id, state, raw)
        values (v_id, v_type, v_at, v_oppid, v_opp, v_gf, v_ga, v_cand.id, 'linked', it -> 'raw');
        n_linked := n_linked + 1;
      elsif v_cand.goals_for = v_gf and v_cand.goals_against = v_ga then
        insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, goals_for, goals_against, match_id, state, raw)
        values (v_id, v_type, v_at, v_oppid, v_opp, v_gf, v_ga, v_cand.id, 'linked', it -> 'raw');
        n_linked := n_linked + 1;
      else
        insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, goals_for, goals_against, state, review_reason, raw)
        values (v_id, v_type, v_at, v_oppid, v_opp, v_gf, v_ga, 'review',
                'Ein manuell eingetragenes Spiel gegen ' || v_opp || ' hat ein anderes Ergebnis (' || v_cand.goals_for || ':' || v_cand.goals_against || ').', it -> 'raw');
        n_review := n_review + 1;
      end if;
    elsif coalesce(cardinality(v_cands), 0) > 1 then
      insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, goals_for, goals_against, state, review_reason, raw)
      values (v_id, v_type, v_at, v_oppid, v_opp, v_gf, v_ga, 'review',
              'Mehrere manuell eingetragene Spiele gegen ' || v_opp || ' passen zeitlich. Bitte zuordnen.', it -> 'raw');
      n_review := n_review + 1;
    else
      insert into public.matches (played_at, opponent, is_home, competition, status, goals_for, goals_against)
      values (v_at, v_opp, true, v_comp, 'completed', v_gf, v_ga)
      returning id into v_new;
      insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, goals_for, goals_against, match_id, state, raw)
      values (v_id, v_type, v_at, v_oppid, v_opp, v_gf, v_ga, v_new, 'imported', it -> 'raw');
      n_imported := n_imported + 1;
    end if;
  end loop;

  return jsonb_build_object('imported', n_imported, 'linked', n_linked, 'review', n_review, 'skipped', n_skipped);
end;
$$;

-- Nur der Server (Edge Function) darf diese Funktion direkt aufrufen
revoke all on function public.ea_apply_matches(jsonb) from public, anon, authenticated;
grant execute on function public.ea_apply_matches(jsonb) to service_role;

-- Manueller Import durch einen Admin (Fallback, wenn EA den Server-Abruf blockiert)
create or replace function public.admin_import_ea_matches(p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.has_role('admin') then
    raise exception 'Keine Berechtigung' using errcode = '42501';
  end if;
  v_result := public.ea_apply_matches(p_items);
  update public.ea_settings
     set last_success_at = now(), last_attempt_at = now(), last_error = null, consecutive_failures = 0,
         last_imported = coalesce((v_result ->> 'imported')::integer, 0) + coalesce((v_result ->> 'linked')::integer, 0)
   where id = 1;
  return v_result;
end;
$$;
revoke all on function public.admin_import_ea_matches(jsonb) from public, anon;
grant execute on function public.admin_import_ea_matches(jsonb) to authenticated;

-- Admin entscheidet über Spiele, die nicht automatisch zugeordnet werden konnten
--   'import': als neues Spiel anlegen | 'link': mit vorhandenem Spiel verknüpfen | 'ignore': nicht übernehmen
create or replace function public.resolve_ea_match(p_ea_match_id text, p_action text, p_match_id uuid default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  e       public.ea_matches;
  v_m     public.matches;
  v_new   uuid;
  v_comp  text;
begin
  if not public.has_role('admin') then
    raise exception 'Keine Berechtigung' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(80008);

  select * into e from public.ea_matches where ea_match_id = p_ea_match_id for update;
  if not found then raise exception 'EA-Spiel nicht gefunden'; end if;
  if e.state not in ('review', 'ignored') then raise exception 'Dieses Spiel ist bereits zugeordnet'; end if;

  if p_action = 'import' then
    v_comp := case e.match_type
      when 'leagueMatch' then 'Pro Clubs Liga'
      when 'playoffMatch' then 'Pro Clubs Playoff'
      else 'Pro Clubs Freundschaftsspiel' end;
    insert into public.matches (played_at, opponent, is_home, competition, status, goals_for, goals_against, created_by)
    values (e.played_at, e.opponent_name, true, v_comp, 'completed', e.goals_for, e.goals_against, auth.uid())
    returning id into v_new;
    update public.ea_matches set match_id = v_new, state = 'imported', review_reason = null where ea_match_id = e.ea_match_id;

  elsif p_action = 'link' then
    if p_match_id is null then raise exception 'Bitte ein Spiel auswählen'; end if;
    select * into v_m from public.matches where id = p_match_id;
    if not found then raise exception 'Spiel nicht gefunden'; end if;
    if exists (select 1 from public.ea_matches where match_id = p_match_id) then
      raise exception 'Dieses Spiel ist bereits mit einem EA-Spiel verknüpft';
    end if;
    -- Ein geplantes Spiel bekommt das Ergebnis. Ein abgeschlossenes Spiel (mit Bericht, Leistungen) bleibt unverändert.
    if v_m.status = 'planned' then
      update public.matches set status = 'completed', goals_for = e.goals_for, goals_against = e.goals_against where id = p_match_id;
    end if;
    update public.ea_matches set match_id = p_match_id, state = 'linked', review_reason = null where ea_match_id = e.ea_match_id;

  elsif p_action = 'ignore' then
    update public.ea_matches set state = 'ignored' where ea_match_id = e.ea_match_id;

  else
    raise exception 'Unbekannte Aktion';
  end if;
end;
$$;
revoke all on function public.resolve_ea_match(text, text, uuid) from public, anon;
grant execute on function public.resolve_ea_match(text, text, uuid) to authenticated;

-- Statusmeldung der Edge Function (Erfolg oder Fehler)
create or replace function public.ea_record_sync(p_ok boolean, p_error text, p_imported integer)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_ok then
    update public.ea_settings
       set last_attempt_at = now(), last_success_at = now(), last_error = null, consecutive_failures = 0, last_imported = coalesce(p_imported, 0)
     where id = 1;
  else
    update public.ea_settings
       set last_attempt_at = now(), last_error = left(coalesce(p_error, 'Unbekannter Fehler'), 500), consecutive_failures = consecutive_failures + 1
     where id = 1;
  end if;
end;
$$;
revoke all on function public.ea_record_sync(boolean, text, integer) from public, anon, authenticated;
grant execute on function public.ea_record_sync(boolean, text, integer) to service_role;

-- 6) Rechte für den Server-Schlüssel der Edge Function (neuere Supabase-Projekte vergeben sie nicht automatisch)
grant usage on schema public to service_role;
grant select, update on public.ea_settings to service_role;
grant select, insert, update on public.ea_matches to service_role;
grant select, insert, update on public.matches to service_role;
