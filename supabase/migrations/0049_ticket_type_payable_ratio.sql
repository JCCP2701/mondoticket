-- Regla de negocio: en todo evento (cada función es su propia unidad de
-- venta), al menos el 60% del aforo total debe estar en tipos de boleto con
-- precio mayor a $0 -- un evento no puede ser mayormente cortesía/gratis.
--
-- Se valida con un CONSTRAINT TRIGGER (en vez de un trigger normal) porque
-- dataService crea los tipos de boleto de un evento con UN SOLO insert de
-- varias filas a la vez (uno pagado + uno de cortesía, por ejemplo). Un
-- trigger normal (fila por fila, inmediato) vería un estado parcial
-- intermedio -- por ejemplo la fila de cortesía ya insertada pero la fila
-- paga del mismo insert todavía no -- y rechazaría el batch por error
-- aunque el resultado final sí cumpla la regla. DEFERRABLE INITIALLY
-- DEFERRED pospone la validación hasta el commit de la transacción, para
-- entonces todas las filas del batch (e inserts/updates/deletes
-- posteriores en la misma transacción) ya están aplicadas, así que lo que
-- se valida es siempre el estado final real, sin importar el orden en que
-- se insertaron las filas.
create function validate_ticket_type_payable_ratio() returns trigger
language plpgsql as $$
declare
  v_event_id uuid := coalesce(new.event_id, old.event_id);
  v_total int;
  v_payable int;
begin
  select coalesce(sum(capacity), 0) into v_total
    from event_ticket_types where event_id = v_event_id;
  select coalesce(sum(capacity), 0) into v_payable
    from event_ticket_types where event_id = v_event_id and price > 0;

  -- v_payable / v_total >= 0.6, con aritmética entera para evitar
  -- problemas de precisión de punto flotante.
  if v_total > 0 and v_payable * 10 < v_total * 6 then
    raise exception 'TICKET_TYPES_PAYABLE_RATIO: at least 60%% of event %''s total capacity (%) must be priced above $0 (currently % payable)',
      v_event_id, v_total, v_payable
      using errcode = 'P0001';
  end if;

  return null; -- ignored for AFTER triggers
end;
$$;

create constraint trigger trg_validate_ticket_type_payable_ratio
after insert or update or delete on event_ticket_types
deferrable initially deferred
for each row execute function validate_ticket_type_payable_ratio();
