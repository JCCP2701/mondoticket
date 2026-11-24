-- El buscador público necesita mostrar si un evento está "en preventa"
-- ahora mismo, pero esa ventana depende de organizations.preventa_duration_
-- value/unit, y organizations tiene RLS restringida a miembros de la
-- organización (0002_rls.sql) -- un visitante anónimo no puede leerla
-- directo. Mismo problema que resolvió get_event_hold_minutes
-- (0035_configurable_reservation_hold.sql) para reservation_hold_minutes:
-- una función security definer que expone solo el cálculo derivado, nunca
-- la fila completa de organizations.
--
-- Reusa preventa_duration_interval() y la misma fórmula de ventana que ya
-- usan reserve_order/create_order_and_tickets (0045_preventa_sales.sql).
create or replace function get_events_sale_status(p_event_ids uuid[])
returns table (
  event_id uuid,
  general_sale_date timestamptz,
  is_preventa boolean,
  on_sale boolean
)
language sql
stable
security definer
as $$
  select
    e.id as event_id,
    e.general_sale_date,
    coalesce(
      e.general_sale_date is not null
      and o.preventa_duration_value is not null
      and now() >= e.general_sale_date - preventa_duration_interval(o.preventa_duration_value, o.preventa_duration_unit)
      and now() < e.general_sale_date,
      false
    ) as is_preventa,
    (e.general_sale_date is null or now() >= e.general_sale_date) as on_sale
  from events e
  join organizations o on o.id = e.organization_id
  where e.id = any(p_event_ids);
$$;

revoke execute on function get_events_sale_status(uuid[]) from public;
grant execute on function get_events_sale_status(uuid[]) to authenticated, anon;
