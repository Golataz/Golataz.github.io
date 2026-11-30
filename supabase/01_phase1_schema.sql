-- =====================================================================
-- Alle Lieben Tom – Phase 1: Profile, Rollen, Sicherheitsregeln
-- Im Supabase-Dashboard unter "SQL Editor" einfügen und ausführen.
-- =====================================================================

-- 1) Die vier möglichen Rollen
create type public.app_role as enum ('admin', 'trainer', 'reporter', 'player');

-- 2) Profile: eine Zeile pro registriertem Nutzer
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  username   text,
  created_at timestamptz not null default now()
);

-- 3) Rollen: welche Nutzer welche Rolle haben (ein Nutzer kann mehrere haben)
create table public.user_roles (
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.app_role not null,
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- 4) Hilfsfunktionen: "Hat der aktuell eingeloggte Nutzer diese Rolle?"
--    security definer = läuft mit erhöhten Rechten, damit die Funktion
--    user_roles lesen kann, ohne selbst von den Regeln blockiert zu werden.
create or replace function public.has_role(_role public.app_role)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = _role
  );
$$;

create or replace function public.has_any_role(_roles public.app_role[])
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = any (_roles)
  );
$$;

-- 5) Automatisch ein Profil anlegen, sobald sich jemand registriert.
--    Neue Nutzer bekommen absichtlich KEINE Rolle.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, username)
  values (
    new.id,
    new.email,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''), split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 6) Schutz: Der letzte Admin kann nicht entfernt werden
create or replace function public.protect_last_admin()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if old.role = 'admin'
     and (select count(*) from public.user_roles where role = 'admin') <= 1 then
    raise exception 'Der letzte Admin kann nicht entfernt werden.';
  end if;
  return old;
end;
$$;

create trigger protect_last_admin
  before delete on public.user_roles
  for each row execute function public.protect_last_admin();

-- 7) Row Level Security (RLS) einschalten: ohne passende Regel ist alles verboten
alter table public.profiles   enable row level security;
alter table public.user_roles enable row level security;

-- 8) Zugriffsrechte: nur eingeloggte Nutzer, und nur das Nötigste
revoke all on public.profiles   from anon, authenticated;
revoke all on public.user_roles from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;   -- nur der Anzeigename ist änderbar

grant select, insert, delete on public.user_roles to authenticated;

-- 9) Regeln für profiles
create policy "profiles: eigenes Profil oder Admin darf lesen"
  on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role('admin'));

create policy "profiles: nur das eigene Profil ändern"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- 10) Regeln für user_roles
create policy "user_roles: eigene Rollen oder Admin darf lesen"
  on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_role('admin'));

create policy "user_roles: nur Admins vergeben Rollen"
  on public.user_roles for insert to authenticated
  with check (public.has_role('admin'));

create policy "user_roles: nur Admins entziehen Rollen"
  on public.user_roles for delete to authenticated
  using (public.has_role('admin'));
