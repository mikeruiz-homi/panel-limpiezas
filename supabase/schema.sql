-- Panel de Limpiezas, Fase A. Ejecutar completo en Supabase > SQL Editor (es re-ejecutable).
-- Seguridad: RLS en todo. La página usa la anon key + el JWT del usuario; el motor (Mac) usa la
-- service_role key, que se salta RLS y es la ÚNICA que puede escribir propuestas/proyeccion/plano.

-- ───────────────────────── Tablas ─────────────────────────
create table if not exists public.usuarios_aprobados (
  email     text primary key check (email = lower(email)),
  nombre    text not null default '',
  rol       text not null check (rol in ('gerencia','encargado')),
  complejos text[] not null default '{}',     -- nombres EXACTOS como salen en la propuesta; ignorado para gerencia
  activo    boolean not null default true
);

create table if not exists public.propuestas (
  id bigint generated always as identity primary key,
  fecha date not null,
  corrida text not null check (corrida in ('04:30','12:00')),
  complejo text not null,
  tipo text, unidad_guesty text not null, mx_location text, departamento text,
  cuartos_sucios int, cuartos text, estado text, fecha_salida date, dias_sucia int,
  motivo text,
  clasificacion text not null check (clasificacion in ('obligatoria','colchon','nivelacion','diferible')),
  fecha_limite date, proxima_llegada date, personas_proxima_llegada int,
  confianza_mapeo text, guesty_id text, mx_location_id text, tipo_id text,
  subido_ts timestamptz not null default now(),
  unique (fecha, corrida, complejo, unidad_guesty)
);
create index if not exists propuestas_fecha_idx on public.propuestas (fecha desc, corrida desc, complejo);

create table if not exists public.proyeccion (
  fecha_base date not null, dia date not null, complejo text not null,   -- complejo '(total)' = suma de todos
  como_hoy int not null default 0, obligatorias int not null default 0,
  colchon int not null default 0, nivelacion int not null default 0,
  primary key (fecha_base, dia, complejo)
);

-- Plano: lista completa de departamentos de El Doce (los "sin acción" no salen en propuestas)
create table if not exists public.plano_unidades (
  complejo text not null, departamento text not null,
  primary key (complejo, departamento)
);

-- Historial solo de inserción: la decisión vigente es la última por (fecha, complejo, unidad).
create table if not exists public.decisiones (
  id bigint generated always as identity primary key,
  fecha date not null, complejo text not null, unidad text not null,
  accion text not null check (accion in ('agregar','quitar')),
  motivo text not null default '',
  email text not null default lower(coalesce(auth.jwt() ->> 'email','')),
  ts timestamptz not null default now()
);
create index if not exists decisiones_idx on public.decisiones (fecha, complejo, ts);

create table if not exists public.confirmaciones (
  id bigint generated always as identity primary key,
  fecha date not null, complejo text not null,
  email text not null default lower(coalesce(auth.jwt() ->> 'email','')),
  ts timestamptz not null default now(), total int not null check (total >= 0)
);
create index if not exists confirmaciones_idx on public.confirmaciones (fecha, complejo, ts);

-- ───────────────────────── Funciones de apoyo ─────────────────────────
create or replace function public.mi_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email','')) $$;

create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select rol from usuarios_aprobados where email = mi_email() and activo $$;

create or replace function public.mis_complejos() returns text[]
language sql stable security definer set search_path = public as $$
  select complejos from usuarios_aprobados where email = mi_email() and activo $$;

create or replace function public.puede_ver(c text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(mi_rol() = 'gerencia' or (mi_rol() = 'encargado' and c = any (mis_complejos())), false) $$;

-- Corte de las 10:00 (hora de Ciudad de México) del día de la fecha: el encargado no escribe después.
create or replace function public.antes_del_corte(f date) returns boolean
language sql stable as $$
  select (now() at time zone 'America/Mexico_City') < (f + time '10:00') $$;

-- ───────────────────────── RLS ─────────────────────────
alter table public.usuarios_aprobados enable row level security;
alter table public.propuestas        enable row level security;
alter table public.proyeccion        enable row level security;
alter table public.plano_unidades    enable row level security;
alter table public.decisiones        enable row level security;
alter table public.confirmaciones    enable row level security;

-- Permisos de tabla: anon no toca nada; authenticated solo lo que las políticas dejen. Sin DELETE ni UPDATE para nadie.
revoke all on public.usuarios_aprobados, public.propuestas, public.proyeccion, public.plano_unidades,
              public.decisiones, public.confirmaciones from anon, authenticated;
grant select on public.usuarios_aprobados, public.propuestas, public.proyeccion, public.plano_unidades to authenticated;
grant select, insert on public.decisiones, public.confirmaciones to authenticated;

drop policy if exists ua_leer on public.usuarios_aprobados;
create policy ua_leer on public.usuarios_aprobados for select to authenticated
  using (email = mi_email() or mi_rol() = 'gerencia');          -- cada quien su fila; gerencia ve todas. Altas/bajas: solo desde el panel de Supabase.

drop policy if exists prop_leer on public.propuestas;
create policy prop_leer on public.propuestas for select to authenticated using (puede_ver(complejo));

drop policy if exists proy_leer on public.proyeccion;
create policy proy_leer on public.proyeccion for select to authenticated
  using (mi_rol() = 'gerencia' or (mi_rol() = 'encargado' and complejo <> '(total)' and puede_ver(complejo)));

drop policy if exists plano_leer on public.plano_unidades;
create policy plano_leer on public.plano_unidades for select to authenticated using (puede_ver(complejo));

drop policy if exists dec_leer on public.decisiones;
create policy dec_leer on public.decisiones for select to authenticated using (puede_ver(complejo));
drop policy if exists dec_insertar on public.decisiones;
create policy dec_insertar on public.decisiones for insert to authenticated
  with check (puede_ver(complejo) and email = mi_email() and (mi_rol() = 'gerencia' or antes_del_corte(fecha)));

drop policy if exists conf_leer on public.confirmaciones;
create policy conf_leer on public.confirmaciones for select to authenticated using (puede_ver(complejo));
drop policy if exists conf_insertar on public.confirmaciones;
create policy conf_insertar on public.confirmaciones for insert to authenticated
  with check (puede_ver(complejo) and email = mi_email() and (mi_rol() = 'gerencia' or antes_del_corte(fecha)));

-- Trigger defensivo: aunque alguien con la service key lo intente por la API, el historial no se edita ni se borra.
create or replace function public.historial_inmutable() returns trigger language plpgsql as $$
begin raise exception 'El historial de % no se modifica ni se borra', tg_table_name; end $$;
drop trigger if exists decisiones_inmutable on public.decisiones;
create trigger decisiones_inmutable before update or delete on public.decisiones for each row execute function public.historial_inmutable();
drop trigger if exists confirmaciones_inmutable on public.confirmaciones;
create trigger confirmaciones_inmutable before update or delete on public.confirmaciones for each row execute function public.historial_inmutable();

-- ───────────────────────── Bloqueo de login para correos no aprobados ─────────────────────────
-- Opción elegida: Auth Hook "Before User Created" (función Postgres). Rechaza la CREACIÓN de cualquier usuario
-- cuyo correo no esté en usuarios_aprobados y activo. Así dar de alta = insertar una fila; el usuario se crea
-- solo en su primer login. Por si acaso, las políticas RLS de arriba también dejan sin datos a cualquier
-- usuario Auth que no esté aprobado. Respaldo opcional: desactivar "Allow new users to sign up" (ver README).
create or replace function public.hook_solo_aprobados(event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare correo text := lower(coalesce(event -> 'user' ->> 'email',''));
begin
  if exists (select 1 from usuarios_aprobados where email = correo and activo) then return '{}'::jsonb; end if;
  return jsonb_build_object('error', jsonb_build_object('message','Este correo no está autorizado. Pide acceso a gerencia.','http_code',403));
end $$;
grant execute on function public.hook_solo_aprobados(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_solo_aprobados(jsonb) from authenticated, anon, public;
-- Después de correr esto: Authentication > Hooks > Before User Created > Postgres function > public.hook_solo_aprobados.

-- Funciones de apoyo: solo para usuarios con sesión
revoke execute on function public.mi_rol(), public.mis_complejos(), public.puede_ver(text) from anon, public;
grant execute on function public.mi_email(), public.mi_rol(), public.mis_complejos(), public.puede_ver(text), public.antes_del_corte(date) to authenticated;

-- ───────────────────────── Ejemplo de alta (edita y ejecuta aparte) ─────────────────────────
-- insert into usuarios_aprobados (email, nombre, rol, complejos) values
--   ('gerente@tuempresa.com', 'Gerencia', 'gerencia', '{}'),
--   ('encargado1@correo.com', 'Encargado El Doce', 'encargado', array['El Doce']);

-- Motor (Mac): proyectos nuevos de Supabase ya no dan privilegios por defecto a service_role.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.usuarios_aprobados, public.propuestas, public.proyeccion, public.plano_unidades, public.decisiones, public.confirmaciones to service_role;
grant usage, select on all sequences in schema public to service_role;
