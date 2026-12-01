-- =====================================================================
-- Phase 9: Live-Taktikboard (gemeinsame Halbzeitbesprechung)
-- Im Supabase Dashboard: SQL Editor -> New query -> alles einfügen -> Run.
-- Das Skript kann gefahrlos mehrfach ausgeführt werden.
--
-- Aufbau:
--   live_sessions  = eine Live-Besprechung (temporär, wird nach 3 Tagen automatisch aufgeräumt)
--   live_items     = ein Element der Besprechung (Spieler-Marker, Pfeil, Notiz/Ansicht) = EINE Zeile
--                    Jedes Element ist eine eigene Zeile. Wer Spieler A verschiebt, überschreibt
--                    deshalb nie die Änderung eines anderen an Spieler B.
--   Schreiben passiert NUR über die Funktionen unten (prüfen Rechte, Größe und Anzahl).
-- Bestehende Taktik-Szenarien (tactic_scenarios) werden nicht angefasst.
-- =====================================================================

-- 1) Hilfsfunktionen -------------------------------------------------
create or replace function public.is_team_member()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.has_any_role(array['admin','trainer','reporter','player']::public.app_role[]);
$$;

-- 2) Tabellen --------------------------------------------------------
create table if not exists public.live_sessions (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  edit_mode   text not null default 'all' check (edit_mode in ('all', 'trainers')),
  status      text not null default 'active' check (status in ('active', 'ended')),
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  ended_at    timestamptz
);
create index if not exists live_sessions_status_idx on public.live_sessions (status, created_at desc);

create table if not exists public.live_items (
  session_id  uuid not null references public.live_sessions (id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 40),
  item_type   text not null check (item_type in ('marker', 'arrow', 'meta')),
  data        jsonb not null default '{}'::jsonb check (pg_column_size(data) < 2000),
  deleted     boolean not null default false,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  primary key (session_id, id)
);

-- ended_at automatisch setzen
create or replace function public.live_sessions_touch()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'ended' and old.status <> 'ended' then
    new.ended_at := now();
  elsif new.status = 'active' then
    new.ended_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists live_sessions_touch on public.live_sessions;
create trigger live_sessions_touch before update on public.live_sessions
  for each row execute function public.live_sessions_touch();

-- Darf der aktuelle Nutzer in dieser Sitzung Änderungen machen?
create or replace function public.can_edit_live(p_session uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.live_sessions s
    where s.id = p_session
      and s.status = 'active'
      and (
        public.has_any_role(array['admin','trainer']::public.app_role[])
        or (s.edit_mode = 'all' and public.is_team_member())
      )
  );
$$;

-- 3) Rechte (RLS) ----------------------------------------------------
alter table public.live_sessions enable row level security;
alter table public.live_items enable row level security;

revoke all on public.live_sessions from anon, authenticated;
revoke all on public.live_items from anon, authenticated;
grant select on public.live_sessions to authenticated;
grant select on public.live_items to authenticated;
grant update (name, edit_mode, status) on public.live_sessions to authenticated;
grant delete on public.live_sessions to authenticated;

drop policy if exists "live_sessions: Team sieht" on public.live_sessions;
create policy "live_sessions: Team sieht" on public.live_sessions
  for select to authenticated using (public.is_team_member());

drop policy if exists "live_sessions: Trainer ändern" on public.live_sessions;
create policy "live_sessions: Trainer ändern" on public.live_sessions
  for update to authenticated
  using (public.has_any_role(array['admin','trainer']::public.app_role[]))
  with check (public.has_any_role(array['admin','trainer']::public.app_role[]));

drop policy if exists "live_sessions: Trainer löschen" on public.live_sessions;
create policy "live_sessions: Trainer löschen" on public.live_sessions
  for delete to authenticated using (public.has_any_role(array['admin','trainer']::public.app_role[]));

drop policy if exists "live_items: Team sieht" on public.live_items;
create policy "live_items: Team sieht" on public.live_items
  for select to authenticated using (public.is_team_member());
-- Kein direktes Einfügen/Ändern/Löschen von Elementen: nur über die Funktionen unten.

-- 4) Funktionen zum Schreiben ---------------------------------------
-- Gemeinsame Logik: Elemente einer Sitzung anlegen/ändern (nur intern aufgerufen).
create or replace function public.live_write_items(p_session uuid, p_items jsonb)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  it jsonb;
  v_id text;
  v_type text;
  v_data jsonb;
  v_deleted boolean;
  v_count int;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Ungültige Daten';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'Zu viele Änderungen auf einmal';
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    v_id := it->>'id';
    v_type := it->>'type';
    v_data := coalesce(it->'data', '{}'::jsonb);
    v_deleted := coalesce((it->>'deleted')::boolean, false);
    if v_id is null or char_length(v_id) not between 1 and 40 or v_type not in ('marker', 'arrow', 'meta') then
      raise exception 'Ungültiges Element';
    end if;
    if jsonb_typeof(v_data) <> 'object' then
      raise exception 'Ungültiges Element';
    end if;

    insert into public.live_items (session_id, id, item_type, data, deleted, updated_by, updated_at)
    values (p_session, v_id, v_type, v_data, v_deleted, auth.uid(), now())
    on conflict (session_id, id) do update
      set data = excluded.data,
          deleted = excluded.deleted,
          updated_by = excluded.updated_by,
          updated_at = now()
      where public.live_items.item_type = excluded.item_type;
  end loop;

  select count(*) into v_count from public.live_items where session_id = p_session;
  if v_count > 600 then
    raise exception 'Diese Besprechung enthält zu viele Elemente';
  end if;
end;
$$;

-- Ändert Elemente einer laufenden Sitzung (Verschieben, Hinzufügen, Löschen, Notiz …)
create or replace function public.live_upsert_items(p_session uuid, p_items jsonb)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.can_edit_live(p_session) then
    raise exception 'Keine Berechtigung, in dieser Besprechung zu zeichnen' using errcode = '42501';
  end if;
  -- pro Sitzung nacheinander, damit gleichzeitige Änderungen sauber geordnet werden
  perform pg_advisory_xact_lock(hashtextextended(p_session::text, 0));
  perform public.live_write_items(p_session, p_items);
  -- Als gelöscht markierte Elemente nach einer Weile wirklich entfernen (hält die Tabelle klein)
  delete from public.live_items
   where session_id = p_session and deleted and updated_at < now() - interval '2 minutes';
end;
$$;

-- Startet eine neue Besprechung (nur Admin/Trainer). p_items = Startaufstellung (darf leer sein).
create or replace function public.create_live_session(p_name text, p_edit_mode text, p_items jsonb)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.has_any_role(array['admin','trainer']::public.app_role[]) then
    raise exception 'Nur Admins und Trainer dürfen eine Besprechung starten' using errcode = '42501';
  end if;
  if p_edit_mode not in ('all', 'trainers') then
    raise exception 'Ungültiger Bearbeitungsmodus';
  end if;
  -- alte Besprechungen automatisch aufräumen
  delete from public.live_sessions where created_at < now() - interval '3 days';

  insert into public.live_sessions (name, edit_mode, created_by)
  values (btrim(p_name), p_edit_mode, auth.uid())
  returning id into v_id;

  perform public.live_write_items(v_id, coalesce(p_items, '[]'::jsonb));
  return v_id;
end;
$$;

revoke all on function public.live_write_items(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.live_upsert_items(uuid, jsonb) from public, anon;
revoke all on function public.create_live_session(text, text, jsonb) from public, anon;
revoke all on function public.can_edit_live(uuid) from public, anon;
revoke all on function public.is_team_member() from public, anon;
grant execute on function public.live_upsert_items(uuid, jsonb) to authenticated;
grant execute on function public.create_live_session(text, text, jsonb) to authenticated;
grant execute on function public.can_edit_live(uuid) to authenticated;
grant execute on function public.is_team_member() to authenticated;

-- 5) Realtime einschalten ----------------------------------------------
-- Fügt die beiden Tabellen zur Realtime-Veröffentlichung hinzu (ohne Fehler, falls schon vorhanden).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'live_items') then
      alter publication supabase_realtime add table public.live_items;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'live_sessions') then
      alter publication supabase_realtime add table public.live_sessions;
    end if;
  end if;
end $$;

-- Kontrolle: sollte zwei Zeilen zeigen (live_items, live_sessions)
select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename like 'live_%';
