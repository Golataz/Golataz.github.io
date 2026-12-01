-- =====================================================================
-- Alle Lieben Tom – Phase 8, Nachtrag 2: Wappen (eigener Club und Gegner)
-- Im SQL Editor ausführen (New query -> einfügen -> Run). Kann mehrfach ausgeführt werden.
-- Voraussetzung: 07 und 09 sind schon ausgeführt.
-- =====================================================================

alter table public.ea_matches  add column if not exists opponent_crest text
  check (opponent_crest is null or opponent_crest ~ '^[0-9]{1,12}$');   -- Wappen-Kennung des Gegners
alter table public.ea_settings add column if not exists own_crest text
  check (own_crest is null or own_crest ~ '^[0-9]{1,12}$');             -- Wappen-Kennung unseres Clubs
alter table public.ea_settings add column if not exists own_club_name text;

-- Admin darf die eigene Wappen-Kennung von Hand eintragen (die Policy "nur Admin ändert" gilt weiter)
grant update (own_crest) on public.ea_settings to authenticated;

-- Importierte Spiele dürfen alle sehen (nur wegen des Gegner-Wappens), aber ohne die Rohdaten (Spalte raw).
-- Zu prüfende Spiele sehen weiter nur Admin und Trainer.
revoke select on public.ea_matches from anon, authenticated;
grant select (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, goals_for, goals_against,
              match_id, state, review_reason, opponent_crest, imported_at)
  on public.ea_matches to anon, authenticated;

drop policy if exists "ea_matches: alle sehen importierte" on public.ea_matches;
create policy "ea_matches: alle sehen importierte"
  on public.ea_matches for select to anon, authenticated
  using (state in ('imported', 'linked'));

grant select, update on public.ea_settings to service_role;
grant select, insert, update on public.ea_matches to service_role;

-- Import-Funktion mit Wappen (ersetzt die Version aus Migration 07)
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
  v_crest    text;
  v_own      text;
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

    v_crest := case when (it ->> 'opponent_crest') ~ '^[0-9]{1,12}$' then it ->> 'opponent_crest' end;
    v_own   := case when (it ->> 'own_crest') ~ '^[0-9]{1,12}$' then it ->> 'own_crest' end;

    if v_id is null or v_type is null or v_type not in ('leagueMatch', 'playoffMatch', 'friendlyMatch')
       or v_at is null or v_gf is null or v_ga is null
       or v_gf not between 0 and 99 or v_ga not between 0 and 99 then
      raise exception 'Ungültiger EA-Spieleintrag';
    end if;

    -- Wappen und Name unseres Clubs aus den EA-Daten merken (für Anzeige auf der Website)
    if v_own is not null then
      update public.ea_settings
         set own_crest = v_own, own_club_name = coalesce(nullif(left(btrim(it ->> 'own_club_name'), 60), ''), own_club_name)
       where id = 1;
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
        insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, opponent_crest, goals_for, goals_against, match_id, state, raw)
        values (v_id, v_type, v_at, v_oppid, v_opp, v_crest, v_gf, v_ga, v_cand.id, 'linked', it -> 'raw');
        n_linked := n_linked + 1;
      elsif v_cand.goals_for = v_gf and v_cand.goals_against = v_ga then
        insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, opponent_crest, goals_for, goals_against, match_id, state, raw)
        values (v_id, v_type, v_at, v_oppid, v_opp, v_crest, v_gf, v_ga, v_cand.id, 'linked', it -> 'raw');
        n_linked := n_linked + 1;
      else
        insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, opponent_crest, goals_for, goals_against, state, review_reason, raw)
        values (v_id, v_type, v_at, v_oppid, v_opp, v_crest, v_gf, v_ga, 'review',
                'Ein manuell eingetragenes Spiel gegen ' || v_opp || ' hat ein anderes Ergebnis (' || v_cand.goals_for || ':' || v_cand.goals_against || ').', it -> 'raw');
        n_review := n_review + 1;
      end if;
    elsif coalesce(cardinality(v_cands), 0) > 1 then
      insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, opponent_crest, goals_for, goals_against, state, review_reason, raw)
      values (v_id, v_type, v_at, v_oppid, v_opp, v_crest, v_gf, v_ga, 'review',
              'Mehrere manuell eingetragene Spiele gegen ' || v_opp || ' passen zeitlich. Bitte zuordnen.', it -> 'raw');
      n_review := n_review + 1;
    else
      insert into public.matches (played_at, opponent, is_home, competition, status, goals_for, goals_against)
      values (v_at, v_opp, true, v_comp, 'completed', v_gf, v_ga)
      returning id into v_new;
      insert into public.ea_matches (ea_match_id, match_type, played_at, opponent_club_id, opponent_name, opponent_crest, goals_for, goals_against, match_id, state, raw)
      values (v_id, v_type, v_at, v_oppid, v_opp, v_crest, v_gf, v_ga, v_new, 'imported', it -> 'raw');
      n_imported := n_imported + 1;
    end if;
  end loop;

  return jsonb_build_object('imported', n_imported, 'linked', n_linked, 'review', n_review, 'skipped', n_skipped);
end;
$$;
