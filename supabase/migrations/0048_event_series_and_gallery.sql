-- Un mismo show puede tener varias funciones/fechas (incluso en distintos
-- recintos), cada una con su propio aforo e inventario de boletos -- igual
-- que cualquier boletera real. En vez de una tabla "shows" separada,
-- agrupamos funciones con una autorreferencia nullable en events:
-- series_parent_id = null -> esta fila ES el show (y también una función
-- real, con su propia fecha/boletos). series_parent_id = <id> -> esta fila
-- es una función adicional de ese show.
--
-- event_ticket_types/orders/tickets siguen colgando de event_id tal cual
-- -- cada función sigue siendo su propia unidad de venta/validación
-- atómica, sin cambios ahí.
alter table events add column series_parent_id uuid references events(id) on delete set null;
create index idx_events_series_parent on events(series_parent_id);

-- name/description/category/image_url "viven" en el padre: una función
-- hija los hereda al crearse y nunca los edita directo (para que el show
-- nunca luzca inconsistente entre sus propias fechas). Esto se hace
-- cumplible a nivel de DB, no solo de convención en el código, con tres
-- funciones de trigger:
--   1) al insertar una hija: valida la jerarquía y copia los 4 campos del padre.
--   2) al editar una hija directo: rechaza si tocan esos 4 campos.
--   3) al editar el padre: propaga esos 4 campos a todas sus hijas.

create function events_before_insert_series() returns trigger
language plpgsql as $$
declare
  v_parent_org uuid;
  v_parent_series uuid;
begin
  if new.series_parent_id is not null then
    if new.series_parent_id = new.id then
      raise exception 'SERIES_SELF_REFERENCE: an event cannot be its own series parent'
        using errcode = 'P0001';
    end if;

    select organization_id, series_parent_id into v_parent_org, v_parent_series
      from events where id = new.series_parent_id;

    if not found then
      raise exception 'SERIES_PARENT_NOT_FOUND: series_parent_id % does not exist', new.series_parent_id
        using errcode = 'P0001';
    end if;

    if v_parent_org <> new.organization_id then
      raise exception 'SERIES_PARENT_WRONG_ORG: series parent must belong to the same organization'
        using errcode = 'P0001';
    end if;

    if v_parent_series is not null then
      raise exception 'SERIES_PARENT_NOT_TOP_LEVEL: series_parent_id must reference a top-level show, not another function'
        using errcode = 'P0001';
    end if;

    select name, description, category, image_url
      into new.name, new.description, new.category, new.image_url
      from events where id = new.series_parent_id;
  end if;

  return new;
end;
$$;

create trigger trg_events_before_insert_series
before insert on events
for each row execute function events_before_insert_series();

create function events_before_update_series() returns trigger
language plpgsql as $$
declare
  v_parent_org uuid;
  v_parent_series uuid;
begin
  if new.series_parent_id is distinct from old.series_parent_id and new.series_parent_id is not null then
    if new.series_parent_id = new.id then
      raise exception 'SERIES_SELF_REFERENCE: an event cannot be its own series parent'
        using errcode = 'P0001';
    end if;

    select organization_id, series_parent_id into v_parent_org, v_parent_series
      from events where id = new.series_parent_id;

    if not found then
      raise exception 'SERIES_PARENT_NOT_FOUND: series_parent_id % does not exist', new.series_parent_id
        using errcode = 'P0001';
    end if;

    if v_parent_org <> new.organization_id then
      raise exception 'SERIES_PARENT_WRONG_ORG: series parent must belong to the same organization'
        using errcode = 'P0001';
    end if;

    if v_parent_series is not null then
      raise exception 'SERIES_PARENT_NOT_TOP_LEVEL: series_parent_id must reference a top-level show, not another function'
        using errcode = 'P0001';
    end if;
  end if;

  -- pg_trigger_depth() = 1 means this UPDATE came directly from a client
  -- statement. A depth > 1 means we're inside the cascade fired by
  -- events_after_update_series_cascade() below, which already set these
  -- fields to match the parent -- that write must be allowed through.
  if new.series_parent_id is not null and pg_trigger_depth() = 1 then
    if new.name is distinct from old.name
      or new.description is distinct from old.description
      or new.category is distinct from old.category
      or new.image_url is distinct from old.image_url
    then
      raise exception 'SERIES_CHILD_READONLY: name/description/category/image_url are only editable on the series parent event'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_events_before_update_series
before update on events
for each row execute function events_before_update_series();

create function events_after_update_series_cascade() returns trigger
language plpgsql as $$
begin
  if new.series_parent_id is null then
    if new.name is distinct from old.name
      or new.description is distinct from old.description
      or new.category is distinct from old.category
      or new.image_url is distinct from old.image_url
    then
      update events
        set name = new.name, description = new.description,
            category = new.category, image_url = new.image_url
        where series_parent_id = new.id;
    end if;
  end if;

  return null; -- ignored for AFTER triggers
end;
$$;

create trigger trg_events_after_update_series_cascade
after update on events
for each row execute function events_after_update_series_cascade();

-- ─── event_images (gallery, always owned by the series parent) ─────────────
create table event_images (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  url text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index idx_event_images_event on event_images(event_id);

create function validate_event_image_parent() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from events where id = new.event_id and series_parent_id is null) then
    raise exception 'EVENT_IMAGE_MUST_BE_PARENT: event_images.event_id must reference a series parent event (series_parent_id is null)'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger trg_validate_event_image_parent
before insert or update on event_images
for each row execute function validate_event_image_parent();

alter table event_images enable row level security;

create policy "anyone can read event images rows" on event_images
  for select using (true);

create policy "org managers insert own event images rows" on event_images
  for insert with check (
    is_superadmin(auth.uid()) or exists (
      select 1 from events e where e.id = event_images.event_id and is_org_manager(auth.uid(), e.organization_id)
    )
  );

create policy "org managers update own event images rows" on event_images
  for update using (
    is_superadmin(auth.uid()) or exists (
      select 1 from events e where e.id = event_images.event_id and is_org_manager(auth.uid(), e.organization_id)
    )
  );

create policy "org managers delete own event images rows" on event_images
  for delete using (
    is_superadmin(auth.uid()) or exists (
      select 1 from events e where e.id = event_images.event_id and is_org_manager(auth.uid(), e.organization_id)
    )
  );

-- ─── Fix check_org_events_per_month to count shows, not functions ──────────
-- A show with 5 functions in the same month must consume 1 contractual
-- slot, not 5 -- the limit is "events per month" in the business sense
-- (shows), not raw row count.
create or replace function check_org_events_per_month() returns trigger
language plpgsql as $$
declare
  v_limit int;
  v_count int;
begin
  if new.series_parent_id is not null then
    return new;
  end if;

  select max_events_per_month into v_limit from organizations where id = new.organization_id;
  if v_limit is not null then
    select count(*) into v_count
      from events
      where organization_id = new.organization_id
        and series_parent_id is null
        and date_trunc('month', event_date) = date_trunc('month', new.event_date);
    if v_count >= v_limit then
      raise exception 'EVENTS_PER_MONTH_LIMIT: organization has reached its contractual limit of % event(s) for %',
        v_limit, to_char(new.event_date, 'YYYY-MM')
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- No backfill needed: every existing event already has series_parent_id =
-- null, i.e. "a show with exactly one function" -- same behavior as today.
