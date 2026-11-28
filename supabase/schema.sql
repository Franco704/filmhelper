-- FilmHelper: pegar entero en Supabase → SQL Editor → Run. Se puede volver a correr sin romper nada.

create table if not exists projects (
  id uuid primary key,
  name text not null,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  invite_code text unique not null default replace(gen_random_uuid()::text, '-', ''),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create table if not exists project_members (
  project_id uuid references projects on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  primary key (project_id, user_id)
);

create table if not exists scenes (
  id uuid primary key,
  project_id uuid not null references projects on delete cascade,
  pos double precision not null,
  blocks jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  locked_by uuid references auth.users on delete set null,
  locked_at timestamptz
);
alter table scenes add column if not exists elements jsonb not null default '[]'; -- desglose
create index if not exists scenes_project_updated on scenes (project_id, updated_at);

-- Plan de rodaje: una fila por proyecto (id = id del proyecto).
create table if not exists boards (
  id uuid primary key references projects on delete cascade,
  days jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- Casting, locaciones, mood boards y planos: un registro genérico por cosa (kind dice qué es).
create table if not exists items (
  id uuid primary key,
  project_id uuid not null references projects on delete cascade,
  kind text not null,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);
create index if not exists items_project_updated on items (project_id, updated_at);

-- El servidor pone la hora: es el cursor de sincronización de todos los dispositivos.
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists projects_touch on projects;
create trigger projects_touch before insert or update on projects for each row execute function touch_updated_at();
drop trigger if exists scenes_touch on scenes;
create trigger scenes_touch before insert or update on scenes for each row execute function touch_updated_at();
drop trigger if exists items_touch on items;
create trigger items_touch before insert or update on items for each row execute function touch_updated_at();
drop trigger if exists boards_touch on boards;
create trigger boards_touch before insert or update on boards for each row execute function touch_updated_at();

-- Quien crea el proyecto queda como dueño.
create or replace function add_owner() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into project_members values (new.id, new.owner, 'owner') on conflict do nothing; return new; end $$;
drop trigger if exists projects_owner on projects;
create trigger projects_owner after insert on projects for each row execute function add_owner();

-- security definer evita que las políticas se llamen a sí mismas en bucle.
create or replace function has_role(pid uuid, roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from project_members where project_id = pid and user_id = auth.uid() and role = any(roles))
$$;

alter table projects enable row level security;
alter table project_members enable row level security;
alter table scenes enable row level security;

drop policy if exists p_select on projects;
create policy p_select on projects for select using (has_role(id, array['owner','editor','viewer']) or owner = auth.uid());
drop policy if exists p_insert on projects;
create policy p_insert on projects for insert with check (owner = auth.uid());
drop policy if exists p_update on projects;
create policy p_update on projects for update using (has_role(id, array['owner'])) with check (owner = auth.uid());

drop policy if exists m_select on project_members;
create policy m_select on project_members for select using (has_role(project_id, array['owner','editor','viewer']));
drop policy if exists m_owner on project_members;
create policy m_owner on project_members for all using (has_role(project_id, array['owner'])) with check (has_role(project_id, array['owner']));

drop policy if exists s_select on scenes;
create policy s_select on scenes for select using (has_role(project_id, array['owner','editor','viewer']));
drop policy if exists s_insert on scenes;
create policy s_insert on scenes for insert with check (has_role(project_id, array['owner','editor']));
drop policy if exists s_update on scenes;
create policy s_update on scenes for update using (has_role(project_id, array['owner','editor']));

alter table boards enable row level security;
drop policy if exists b_select on boards;
create policy b_select on boards for select using (has_role(id, array['owner','editor','viewer']));
drop policy if exists b_insert on boards;
create policy b_insert on boards for insert with check (has_role(id, array['owner','editor']));
drop policy if exists b_update on boards;
create policy b_update on boards for update using (has_role(id, array['owner','editor']));

alter table items enable row level security;
drop policy if exists i_select on items;
create policy i_select on items for select using (has_role(project_id, array['owner','editor','viewer']));
drop policy if exists i_insert on items;
create policy i_insert on items for insert with check (has_role(project_id, array['owner','editor']));
drop policy if exists i_update on items;
create policy i_update on items for update using (has_role(project_id, array['owner','editor']));

-- Unirse con el código de invitación (entra como editor; el dueño puede cambiarlo).
create or replace function join_project(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if auth.uid() is null then raise exception 'Hay que iniciar sesión'; end if;
  select id into pid from projects where invite_code = code and not deleted;
  if pid is null then raise exception 'Código de invitación inválido'; end if;
  insert into project_members values (pid, auth.uid(), 'editor') on conflict do nothing;
  return pid;
end $$;

-- Bloqueo de escena: dura 5 minutos si no se renueva (la app lo renueva mientras se edita).
create or replace function lock_scene(scene uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  select project_id into pid from scenes where id = scene;
  if pid is null then return true; end if; -- todavía no se subió: nadie más la ve
  if not has_role(pid, array['owner','editor']) then return false; end if;
  update scenes set locked_by = auth.uid(), locked_at = now()
    where id = scene and (locked_by is null or locked_by = auth.uid() or locked_at < now() - interval '5 minutes');
  return found;
end $$;

create or replace function unlock_scene(scene uuid) returns void
language sql security definer set search_path = public as $$
  update scenes set locked_by = null, locked_at = null where id = scene and locked_by = auth.uid()
$$;

-- Consulta liviana para la tarea diaria que evita que Supabase pause el proyecto.
create or replace function keepalive() returns int language sql as $$ select 1 $$;
