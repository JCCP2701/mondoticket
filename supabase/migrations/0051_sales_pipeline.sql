-- Pipeline de ventas para el super admin: leads/prospectos antes de convertirse
-- en organizaciones (clientes). Tanto las etapas del pipeline como los campos
-- capturados por lead son administrables desde la UI (el super admin los agrega,
-- renombra o quita), así que en vez de columnas fijas en `leads`, los valores
-- viven en un jsonb (`custom_fields`) cuyo esquema lo define `lead_fields`.
--
-- Para que la conversión automática a `organizations` (al llegar a la etapa
-- "ganado") siga funcionando sin hardcodear qué campo es "el email" o "el
-- nombre", cada `lead_fields` puede marcar opcionalmente a qué columna de
-- `organizations` se mapea (`maps_to_org_field`). Mientras exista un campo
-- mapeado a "name" con valor, el trigger arma la organización.

-- ─── lead_pipeline_stages ───────────────────────────────────────────────────
create table lead_pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  stage_type text not null default 'open' check (stage_type in ('open', 'won', 'lost')),
  color text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

alter table lead_pipeline_stages enable row level security;

create policy "superadmin manages pipeline stages" on lead_pipeline_stages
  for all using (is_superadmin(auth.uid())) with check (is_superadmin(auth.uid()));

-- ─── lead_fields (definición administrable de los campos de un lead) ───────
create table lead_fields (
  id uuid primary key default gen_random_uuid(),
  field_key text not null unique,
  label text not null,
  field_type text not null check (field_type in ('text', 'textarea', 'number', 'email', 'phone', 'date', 'select')),
  options jsonb,
  maps_to_org_field text check (maps_to_org_field in
    ('name', 'legal_name', 'rfc', 'address', 'contact_name', 'contact_email', 'contact_phone')),
  required boolean not null default false,
  show_on_card boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (maps_to_org_field)
);

alter table lead_fields enable row level security;

create policy "superadmin manages lead fields" on lead_fields
  for all using (is_superadmin(auth.uid())) with check (is_superadmin(auth.uid()));

-- ─── leads ──────────────────────────────────────────────────────────────────
create table leads (
  id uuid primary key default gen_random_uuid(),
  display_name text not null default 'Sin nombre',
  stage_id uuid not null references lead_pipeline_stages(id) on delete restrict,
  custom_fields jsonb not null default '{}',
  converted_organization_id uuid references organizations(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_leads_stage on leads(stage_id);

alter table leads enable row level security;

create policy "superadmin manages leads" on leads
  for all using (is_superadmin(auth.uid())) with check (is_superadmin(auth.uid()));

-- ─── Conversión automática a organización al llegar a una etapa "won" ──────
-- Un único trigger BEFORE INSERT/UPDATE que:
--   1) sincroniza display_name desde el campo mapeado a "name" (si hay valor)
--   2) si la etapa destino es stage_type = 'won' y el lead aún no está
--      convertido, arma e inserta la fila de `organizations` leyendo los
--      custom_fields mapeados, y guarda el id en converted_organization_id
--      (nunca vuelve a convertir dos veces el mismo lead).
-- Si no hay ningún campo mapeado a "name" con valor, lanza una excepción
-- legible (mismo estilo que TICKET_TYPES_PAYABLE_RATIO en 0049) para que la
-- UI la muestre en vez de romper la página.
create function leads_before_write() returns trigger
language plpgsql as $$
declare
  v_name_key text;
  v_stage_type text;
  v_org_id uuid;
  v_field record;
  v_name text;
  v_legal_name text;
  v_rfc text;
  v_address text;
  v_contact_name text;
  v_contact_email text;
  v_contact_phone text;
begin
  select field_key into v_name_key from lead_fields where maps_to_org_field = 'name' limit 1;
  if v_name_key is not null and new.custom_fields ? v_name_key then
    new.display_name := coalesce(nullif(new.custom_fields ->> v_name_key, ''), new.display_name);
  end if;
  new.updated_at := now();

  if new.converted_organization_id is null then
    select stage_type into v_stage_type from lead_pipeline_stages where id = new.stage_id;

    if v_stage_type = 'won' then
      for v_field in select field_key, maps_to_org_field from lead_fields where maps_to_org_field is not null loop
        case v_field.maps_to_org_field
          when 'name' then v_name := new.custom_fields ->> v_field.field_key;
          when 'legal_name' then v_legal_name := new.custom_fields ->> v_field.field_key;
          when 'rfc' then v_rfc := new.custom_fields ->> v_field.field_key;
          when 'address' then v_address := new.custom_fields ->> v_field.field_key;
          when 'contact_name' then v_contact_name := new.custom_fields ->> v_field.field_key;
          when 'contact_email' then v_contact_email := new.custom_fields ->> v_field.field_key;
          when 'contact_phone' then v_contact_phone := new.custom_fields ->> v_field.field_key;
        end case;
      end loop;

      if v_name is null or trim(v_name) = '' then
        raise exception 'LEAD_MISSING_ORG_NAME: para convertir este lead a organización, llena un campo mapeado a "Nombre" (organizations.name)' using errcode = 'P0001';
      end if;

      insert into organizations (name, legal_name, rfc, address, contact_name, contact_email, contact_phone)
      values (v_name, v_legal_name, v_rfc, v_address, v_contact_name, v_contact_email, v_contact_phone)
      returning id into v_org_id;

      new.converted_organization_id := v_org_id;
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_leads_before_write before insert or update on leads
for each row execute function leads_before_write();

-- ─── Datos semilla: pipeline y campos típicos, editables luego desde la UI ─
insert into lead_pipeline_stages (name, stage_type, color, sort_order) values
  ('Lead', 'open', '#94a3b8', 0),
  ('Contactado', 'open', '#60a5fa', 1),
  ('Propuesta', 'open', '#a78bfa', 2),
  ('Negociación', 'open', '#f59e0b', 3),
  ('Ganado', 'won', '#22c55e', 4),
  ('Perdido', 'lost', '#ef4444', 5);

insert into lead_fields (field_key, label, field_type, maps_to_org_field, required, show_on_card, sort_order) values
  ('company_name', 'Nombre de la empresa', 'text', 'name', true, true, 0),
  ('contact_name', 'Nombre de contacto', 'text', 'contact_name', false, true, 1),
  ('contact_email', 'Correo de contacto', 'email', 'contact_email', false, true, 2),
  ('contact_phone', 'Teléfono', 'phone', 'contact_phone', false, false, 3),
  ('notes', 'Notas', 'textarea', null, false, false, 4);
