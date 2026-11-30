-- =====================================================================
-- Alle Lieben Tom – Phase 7: „Tägliche Tröte“ (Artikel, Likes, Kommentare, Bilder)
-- Im Supabase-Dashboard: SQL Editor -> New query -> einfügen -> Run.
-- Voraussetzung: Phase 1 bis 6 (genutzt werden has_role, has_any_role, profiles, matches).
-- Es werden KEINE bestehenden Tabellen oder Rollen verändert.
-- =====================================================================

-- 1) Berechtigungen als Funktionen
--    Die Rolle "reporter" gibt es seit Phase 1. Sie bekommt hier zwei Rechte dazu:
--    Artikel schreiben und Artikel veröffentlichen. Bestehende Rechte bleiben unberührt.
--    Admin und Trainer dürfen beides ebenfalls (und zusätzlich alle Artikel verwalten, siehe Policies).
--    Sollte sich das später ändern, genügt es, diese beiden Funktionen anzupassen.
create or replace function public.can_write_articles()
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_any_role(array['admin','trainer','reporter']::public.app_role[]); $$;

create or replace function public.can_publish_articles()
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_any_role(array['admin','trainer','reporter']::public.app_role[]); $$;

-- 2) Artikel
create table public.articles (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(btrim(title)) between 1 and 120),
  subtitle     text check (subtitle is null or char_length(subtitle) <= 300),
  body         text not null default '' check (char_length(body) <= 30000),
  excerpt      text generated always as (left(body, 300)) stored,        -- Kurzvorschau für die Übersicht
  category     text not null default 'news'
               check (category in ('match_report','news','announcement','interview','team_story','humor','other')),
  status       text not null default 'draft' check (status in ('draft','published')),
  cover_path   text,                                                      -- Datei im Bucket "article-images"
  images       text[] not null default '{}' check (cardinality(images) <= 8),   -- weitere Bilder
  match_id     uuid references public.matches (id) on delete set null,  -- optional: Bezug zu einem Spiel
  author_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name  text not null default 'Redaktion',                         -- Anzeigename (wird automatisch gesetzt)
  published_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index articles_status_published_idx on public.articles (status, published_at desc);
create index articles_author_idx on public.articles (author_id);
create index articles_match_idx on public.articles (match_id);

-- Autor-Name (aus dem Profil) und Veröffentlichungsdatum automatisch setzen
create or replace function public.articles_before_write()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.author_name := coalesce((select nullif(btrim(username), '') from public.profiles where id = new.author_id), 'Redaktion');
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger articles_before_write
  before insert or update on public.articles
  for each row execute function public.articles_before_write();

-- 3) Likes: Der Primärschlüssel (article_id, user_id) verhindert doppelte Likes in der Datenbank
create table public.article_likes (
  article_id uuid not null references public.articles (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (article_id, user_id)
);
create index article_likes_user_idx on public.article_likes (user_id);

-- 4) Kommentare
create table public.article_comments (
  id          uuid primary key default gen_random_uuid(),
  article_id  uuid not null references public.articles (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name text not null default 'Unbekannt',
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index article_comments_article_idx on public.article_comments (article_id, created_at);

create or replace function public.comments_before_write()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.author_name := coalesce((select nullif(btrim(username), '') from public.profiles where id = new.user_id), 'Unbekannt');
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger comments_before_write
  before insert or update on public.article_comments
  for each row execute function public.comments_before_write();

-- 5) Zugriffsrechte (Tabellenebene) – so wenig wie nötig
alter table public.articles         enable row level security;
alter table public.article_likes    enable row level security;
alter table public.article_comments enable row level security;

revoke all on public.articles, public.article_likes, public.article_comments from anon, authenticated;

grant select on public.articles, public.article_likes, public.article_comments to anon, authenticated;

-- author_id, author_name, created_at kann niemand selbst setzen oder ändern
grant insert (title, subtitle, body, category, status, cover_path, images, match_id, published_at) on public.articles to authenticated;
grant update (title, subtitle, body, category, status, cover_path, images, match_id, published_at) on public.articles to authenticated;
grant delete on public.articles to authenticated;

grant insert (article_id) on public.article_likes to authenticated;
grant delete on public.article_likes to authenticated;

grant insert (article_id, body) on public.article_comments to authenticated;
grant update (body) on public.article_comments to authenticated;
grant delete on public.article_comments to authenticated;

-- 6) Regeln für Artikel
--    Lesen: Veröffentlichte Artikel alle. Entwürfe nur ihr Autor (mit Schreibrecht) sowie Admin und Trainer.
create policy "articles: veröffentlichte lesen, Entwürfe nur Berechtigte"
  on public.articles for select to anon, authenticated
  using (
    status = 'published'
    or (author_id = auth.uid() and public.can_write_articles())
    or public.has_any_role(array['admin','trainer']::public.app_role[])
  );

create policy "articles: Berechtigte schreiben eigene Artikel"
  on public.articles for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.can_write_articles()
    and (status = 'draft' or public.can_publish_articles())
  );

create policy "articles: eigene Artikel ändern, Admin und Trainer alle"
  on public.articles for update to authenticated
  using (
    public.has_any_role(array['admin','trainer']::public.app_role[])
    or (author_id = auth.uid() and public.can_write_articles())
  )
  with check (
    (public.has_any_role(array['admin','trainer']::public.app_role[])
     or (author_id = auth.uid() and public.can_write_articles()))
    and (status = 'draft' or public.can_publish_articles())
  );

create policy "articles: eigene Artikel löschen, Admin und Trainer alle"
  on public.articles for delete to authenticated
  using (
    public.has_any_role(array['admin','trainer']::public.app_role[])
    or (author_id = auth.uid() and public.can_write_articles())
  );

-- 7) Regeln für Likes (nur bei veröffentlichten Artikeln, nur eigene)
create policy "likes: lesen"
  on public.article_likes for select to anon, authenticated
  using (exists (select 1 from public.articles a where a.id = article_id and a.status = 'published'));

create policy "likes: eingeloggt liken"
  on public.article_likes for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.articles a where a.id = article_id and a.status = 'published')
  );

create policy "likes: eigenen Like entfernen"
  on public.article_likes for delete to authenticated
  using (user_id = auth.uid());

-- 8) Regeln für Kommentare
create policy "comments: lesen"
  on public.article_comments for select to anon, authenticated
  using (exists (select 1 from public.articles a where a.id = article_id and a.status = 'published'));

create policy "comments: eingeloggt kommentieren"
  on public.article_comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.articles a where a.id = article_id and a.status = 'published')
  );

create policy "comments: nur eigene bearbeiten"
  on public.article_comments for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "comments: eigene löschen, Admin moderiert"
  on public.article_comments for delete to authenticated
  using (user_id = auth.uid() or public.has_role('admin'));

-- 9) Speicher für Artikelbilder: öffentlicher Bucket, max. 3 MB, nur Bildformate.
--    Dateien liegen immer in einem Ordner mit der Nutzer-ID: <user-id>/<datei>.jpg
--    So kann niemand Bilder anderer überschreiben oder löschen (außer Admin und Trainer).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('article-images', 'article-images', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "article-images: alle dürfen ansehen"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'article-images');

create policy "article-images: Berechtigte laden in ihren Ordner hoch"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'article-images'
              and public.can_write_articles()
              and (storage.foldername(name))[1] = auth.uid()::text);

create policy "article-images: nur eigene Dateien ändern, Admin und Trainer alle"
  on storage.objects for update to authenticated
  using (bucket_id = 'article-images'
         and public.can_write_articles()
         and ((storage.foldername(name))[1] = auth.uid()::text
              or public.has_any_role(array['admin','trainer']::public.app_role[])))
  with check (bucket_id = 'article-images'
              and public.can_write_articles()
              and ((storage.foldername(name))[1] = auth.uid()::text
                   or public.has_any_role(array['admin','trainer']::public.app_role[])));

create policy "article-images: nur eigene Dateien löschen, Admin und Trainer alle"
  on storage.objects for delete to authenticated
  using (bucket_id = 'article-images'
         and public.can_write_articles()
         and ((storage.foldername(name))[1] = auth.uid()::text
              or public.has_any_role(array['admin','trainer']::public.app_role[])));
