-- Extiende el pipeline de ventas (0051) para que:
--   1) un broker pueda subir sus propios prospectos, quedando "pendiente de
--      validar" hasta que un super admin lo apruebe/rechace;
--   2) el super admin pueda asignar (o no) un broker a cualquier lead;
--   3) quede un historial de cambios de etapa, necesario para los reportes
--      semanales/mensuales y para filtrar "creado en diciembre, cerrado en
--      enero" (updated_at no sirve: cambia con cualquier edición, no solo
--      al mover de etapa);
--   4) los brokers puedan capturar "necesidades" por prospecto, que solo el
--      super admin resuelve (se cuentan como "hits" en el reporte).

-- ─── leads: asignación de broker + flujo de validación ─────────────────────
alter table leads
  add column broker_profile_id uuid references profiles(id),
  add column review_status text not null default 'approved' check (review_status in ('pending_review', 'approved', 'rejected')),
  add column rejection_reason text;

create index idx_leads_broker on leads(broker_profile_id);

-- ─── is_broker: mismo molde que is_superadmin (0002_rls.sql) ───────────────
create or replace function is_broker(uid uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (select 1 from profiles where id = uid and role = 'broker');
$$;

-- Un broker lee su propio pipeline; el catálogo de etapas/campos no es
-- sensible y lo necesita para armar su formulario de alta.
create policy "broker reads own leads" on leads
  for select using (broker_profile_id = auth.uid());

create policy "broker reads pipeline stages" on lead_pipeline_stages
  for select using (is_broker(auth.uid()));

create policy "broker reads lead fields" on lead_fields
  for select using (is_broker(auth.uid()));

-- ─── Conversión a organización: ahora también exige review_status='approved' ─
-- (defensivo — en la práctica un lead pending_review nunca llega a una etapa
-- "won" porque submit_broker_lead() siempre lo crea en una etapa "open" y la
-- UI no expone el tablero de etapas hasta que está aprobado).
create or replace function leads_before_write() returns trigger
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

    if v_stage_type = 'won' and new.review_status = 'approved' then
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

-- ─── lead_stage_history ─────────────────────────────────────────────────────
create table lead_stage_history (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads(id) on delete cascade,
  from_stage_id uuid references lead_pipeline_stages(id),
  to_stage_id uuid not null references lead_pipeline_stages(id),
  changed_at timestamptz not null default now()
);

create index idx_lead_stage_history_lead on lead_stage_history(lead_id);
create index idx_lead_stage_history_changed_at on lead_stage_history(changed_at);

alter table lead_stage_history enable row level security;

create policy "superadmin manages lead stage history" on lead_stage_history
  for all using (is_superadmin(auth.uid())) with check (is_superadmin(auth.uid()));

create policy "broker reads own leads stage history" on lead_stage_history
  for select using (
    exists (select 1 from leads l where l.id = lead_stage_history.lead_id and l.broker_profile_id = auth.uid())
  );

-- Se registra en un trigger AFTER (no en leads_before_write, que es BEFORE):
-- en un trigger BEFORE INSERT la fila de `leads` todavía no existe en la
-- tabla, así que un insert a lead_stage_history(lead_id) fallaría la FK.
create function leads_after_write() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into lead_stage_history (lead_id, from_stage_id, to_stage_id, changed_at)
    values (new.id, null, new.stage_id, new.updated_at);
  elsif tg_op = 'UPDATE' and new.stage_id is distinct from old.stage_id then
    insert into lead_stage_history (lead_id, from_stage_id, to_stage_id, changed_at)
    values (new.id, old.stage_id, new.stage_id, new.updated_at);
  end if;
  return null;
end;
$$;

create trigger trg_leads_after_write after insert or update on leads
for each row execute function leads_after_write();

-- ─── lead_needs (por prospecto; el broker captura, solo superadmin resuelve) ─
create table lead_needs (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads(id) on delete cascade,
  description text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_by uuid not null default auth.uid() references profiles(id),
  resolved_by uuid references profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_lead_needs_lead on lead_needs(lead_id);
create index idx_lead_needs_status on lead_needs(status);

alter table lead_needs enable row level security;

create policy "superadmin manages lead needs" on lead_needs
  for all using (is_superadmin(auth.uid())) with check (is_superadmin(auth.uid()));

create policy "broker reads own leads needs" on lead_needs
  for select using (
    exists (select 1 from leads l where l.id = lead_needs.lead_id and l.broker_profile_id = auth.uid())
  );

create policy "broker creates needs on own leads" on lead_needs
  for insert with check (
    created_by = auth.uid()
    and exists (select 1 from leads l where l.id = lead_needs.lead_id and l.broker_profile_id = auth.uid())
  );

-- ─── submit_broker_lead: única vía de escritura de un broker sobre leads ───
-- security definer porque leads solo tiene policies de super admin para
-- insert/update/delete — evita que el broker falsifique broker_profile_id o
-- se autoapruebe (review_status siempre entra en 'pending_review').
create function submit_broker_lead(p_custom_fields jsonb) returns uuid
language plpgsql
security definer
as $$
declare
  v_stage_id uuid;
  v_lead_id uuid;
begin
  if not is_broker(auth.uid()) then
    raise exception 'NOT_A_BROKER: solo un broker puede subir un prospecto por esta vía' using errcode = 'P0001';
  end if;

  select id into v_stage_id from lead_pipeline_stages where stage_type = 'open' order by sort_order limit 1;
  if v_stage_id is null then
    raise exception 'NO_OPEN_STAGE_CONFIGURED: no hay ninguna etapa abierta configurada en el pipeline' using errcode = 'P0001';
  end if;

  insert into leads (stage_id, custom_fields, broker_profile_id, review_status)
  values (v_stage_id, p_custom_fields, auth.uid(), 'pending_review')
  returning id into v_lead_id;

  return v_lead_id;
end;
$$;

grant execute on function submit_broker_lead(jsonb) to authenticated;
