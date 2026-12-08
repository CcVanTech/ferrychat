-- Vocero CRM · esquema multiempresa (BORRADOR, NO APLICADO) · 2026-12-08
-- Supabase (Postgres 15+). Cada empresa ve solo sus filas (RLS en TODAS las tablas).
-- Límite: máximo 2 cuentas por número de WhatsApp de la empresa (+ cuentas_extra pagadas).

-- ── Empresas y miembros ─────────────────────────────────────────────
create table public.empresas (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null,
  whatsapp_numero text not null unique,           -- formato E.164, ej. +593991234567
  cuentas_extra   int  not null default 0 check (cuentas_extra >= 0), -- solo lo cambia el admin (service_role)
  creada_en       timestamptz not null default now()
);

create table public.miembros (
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  user_id    uuid not null references auth.users(id)       on delete cascade,
  rol        text not null default 'usuario' check (rol in ('dueno','usuario')),
  creado_en  timestamptz not null default now(),
  primary key (empresa_id, user_id)
);
create index on public.miembros (user_id);

-- ¿El usuario actual pertenece a la empresa? (security definer evita recursión de RLS)
create or replace function public.es_miembro(e uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from miembros where empresa_id = e and user_id = auth.uid());
$$;

-- Límite de cuentas, validado en la base (bloquea la 3.ª aunque se salten la pantalla)
create or replace function public.validar_limite_cuentas()
returns trigger language plpgsql security definer set search_path = public as $$
declare usadas int; permitidas int;
begin
  perform 1 from empresas where id = new.empresa_id for update;  -- evita carreras
  select count(*) into usadas from miembros where empresa_id = new.empresa_id;
  select 2 + cuentas_extra into permitidas from empresas where id = new.empresa_id;
  if usadas >= permitidas then
    raise exception 'LIMITE_CUENTAS: Tu plan incluye 2 cuentas por número de WhatsApp; pide cuentas extra.'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_limite_cuentas before insert on public.miembros
  for each row execute function public.validar_limite_cuentas();

-- ── Datos del negocio (todas con empresa_id) ─────────────────────────
create table public.contactos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nombre text not null, telefono text, email text, clasificacion text,
  direcciones jsonb not null default '[]', notas text,
  creado_en timestamptz not null default now()
);
create table public.productos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  sku text not null, nombre text not null, unidad text, precio numeric(12,2) not null default 0,
  stock numeric(12,2) not null default 0, minimo numeric(12,2) not null default 0,
  familia text, subfamilia text, categoria text, descripcion text,
  graba_iva boolean not null default true, iva_porcentaje numeric(5,2) default 15,
  unique (empresa_id, sku)
);
create table public.movimientos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  producto_id uuid references public.productos(id) on delete set null,
  tipo text not null check (tipo in ('Entrada','Salida','Ajuste')),
  cantidad numeric(12,2) not null, motivo text, quedan numeric(12,2),
  creado_en timestamptz not null default now()
);
create table public.pedidos (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  contacto_id uuid references public.contactos(id) on delete set null,
  direccion jsonb not null,                 -- DireccionEnvio de AI Studio
  items jsonb not null default '[]',        -- ItemPedido[] (combos incluidos)
  total numeric(12,2), fecha_envio date,
  estado text not null default 'pendiente' check (estado in ('pendiente','preparando','en_camino','entregado')),
  estado_pago text, monto_abonado numeric(12,2) default 0, impreso boolean not null default false,
  creado_en timestamptz not null default now()
);
create table public.leads (               -- Pipeline
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  contacto_id uuid references public.contactos(id) on delete set null,
  etapa text not null, monto numeric(12,2), datos jsonb not null default '{}',
  actualizado_en timestamptz not null default now()
);
create table public.conversaciones (      -- Bandeja
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  contacto_id uuid references public.contactos(id) on delete set null,
  canal text not null default 'whatsapp', ultimo_mensaje_en timestamptz
);
create table public.mensajes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  conversacion_id uuid not null references public.conversaciones(id) on delete cascade,
  de_cliente boolean not null, texto text, creado_en timestamptz not null default now()
);
create table public.promociones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  codigo text not null, descripcion text, tipo_descuento text check (tipo_descuento in ('porcentaje','dolares')),
  valor numeric(12,2) not null, aplica_a_todos boolean default true, productos_skus text[] default '{}',
  activa boolean default true, usos int default 0, unique (empresa_id, codigo)
);
create table public.ajustes (             -- organización de inventario, etiquetas, WhatsApp, etc.
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  datos jsonb not null default '{}'
);

-- ── RLS: obligatorio en todas ───────────────────────────────────────
alter table public.empresas enable row level security;
alter table public.miembros enable row level security;
create policy ver_mi_empresa on public.empresas for select using (public.es_miembro(id));
create policy ver_miembros   on public.miembros for select using (public.es_miembro(empresa_id));
-- Altas de empresa y de miembros: solo por función del servidor (service_role) o invitación del dueño (fase siguiente).

do $$
declare t text;
begin
  foreach t in array array['contactos','productos','movimientos','pedidos','leads',
                           'conversaciones','mensajes','promociones','ajustes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy solo_mi_empresa on public.%I for all
                      using (public.es_miembro(empresa_id))
                      with check (public.es_miembro(empresa_id))', t);
    execute format('create index on public.%I (empresa_id)', t);
  end loop;
end $$;
-- Nota: 'ajustes' ya tiene índice por PK; el índice extra es inofensivo (se puede quitar).
