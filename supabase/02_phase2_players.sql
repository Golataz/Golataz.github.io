-- =====================================================================
-- Alle Lieben Tom – Phase 2: Spielerkader
-- Im Supabase-Dashboard unter "SQL Editor" einfügen und ausführen.
-- Voraussetzung: 01_phase1_schema.sql wurde bereits ausgeführt
-- (wir nutzen die dort angelegte Funktion has_any_role).
-- =====================================================================

-- 1) Tabelle der Spieler
create table public.players (
  id              uuid primary key default gen_random_uuid(),
  name            text not null
                  check (char_length(btrim(name)) between 1 and 40),
  player_position text not null
                  check (player_position in ('TW','LV','IV','RV','ZDM','ZM','ZOM','LM','RM','LF','RF','ST')),
  jersey_number   smallint not null
                  check (jersey_number between 0 and 99),
  photo_path      text,                                   -- Dateiname im Bucket "player-photos"
  created_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Jede Rückennummer darf im Kader nur einmal vorkommen
create unique index players_jersey_number_key on public.players (jersey_number);

-- 2) "updated_at" automatisch aktuell halten
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger players_set_updated_at
  before update on public.players
  for each row execute function public.set_updated_at();

-- 3) Row Level Security einschalten: ohne passende Regel ist alles verboten
alter table public.players enable row level security;

-- 4) Zugriffsrechte (Stufe 1): wer darf überhaupt welche Art von Befehl senden?
--    Besucher ohne Login ("anon") dürfen nur lesen.
--    Bei insert/update nennen wir die erlaubten Spalten einzeln,
--    damit z. B. created_by nicht von außen gesetzt werden kann.
revoke all on public.players from anon, authenticated;

grant select on public.players to anon, authenticated;
grant insert (name, player_position, jersey_number, photo_path) on public.players to authenticated;
grant update (name, player_position, jersey_number, photo_path) on public.players to authenticated;
grant delete on public.players to authenticated;

-- 5) Regeln (Stufe 2, RLS): welche Zeilen dürfen betroffen sein?
create policy "players: alle dürfen den Kader sehen"
  on public.players for select to anon, authenticated
  using (true);

create policy "players: nur Admin und Trainer fügen hinzu"
  on public.players for insert to authenticated
  with check (public.has_any_role(array['admin','trainer']::public.app_role[]));

create policy "players: nur Admin und Trainer ändern"
  on public.players for update to authenticated
  using      (public.has_any_role(array['admin','trainer']::public.app_role[]))
  with check (public.has_any_role(array['admin','trainer']::public.app_role[]));

create policy "players: nur Admin und Trainer löschen"
  on public.players for delete to authenticated
  using (public.has_any_role(array['admin','trainer']::public.app_role[]));

-- 6) Speicher für Profilbilder: öffentlicher Bucket, max. 1 MB pro Bild, nur Bildformate
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-photos', 'player-photos', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- 7) Regeln für die Bilddateien: ansehen darf jeder, hochladen/ändern/löschen nur Admin und Trainer
create policy "player-photos: alle dürfen ansehen"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'player-photos');

create policy "player-photos: nur Admin und Trainer laden hoch"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'player-photos'
              and public.has_any_role(array['admin','trainer']::public.app_role[]));

create policy "player-photos: nur Admin und Trainer ändern"
  on storage.objects for update to authenticated
  using      (bucket_id = 'player-photos'
              and public.has_any_role(array['admin','trainer']::public.app_role[]))
  with check (bucket_id = 'player-photos'
              and public.has_any_role(array['admin','trainer']::public.app_role[]));

create policy "player-photos: nur Admin und Trainer löschen"
  on storage.objects for delete to authenticated
  using (bucket_id = 'player-photos'
         and public.has_any_role(array['admin','trainer']::public.app_role[]));
