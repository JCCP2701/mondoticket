-- Datos de demostración para el pipeline de ventas: 25 prospectos repartidos
-- en todas las etapas y estatus, asignados (casi todos) al broker existente,
-- con fechas repartidas en las últimas ~8 semanas para que el reporte
-- semanal, los filtros de fecha y las necesidades por prospecto tengan algo
-- que mostrar. No es una migración (no cambia esquema): correr una sola vez
-- en el SQL Editor de Supabase, ya con 0051 y 0052 aplicadas.
--
-- Las etapas del pipeline son administrables (el super admin las renombra,
-- agrega o quita desde la UI), así que este script nunca busca una etapa
-- por nombre — solo por `stage_type` ('open'/'won'/'lost') y `sort_order`,
-- que es lo único estable.
--
-- Reinserta los historiales de etapa a mano (con fechas pasadas realistas)
-- en vez de dejar que los triggers los generen con `now()`, así que se
-- desactivan temporalmente trg_leads_before_write/trg_leads_after_write
-- mientras corre el seed y se reactivan al final.

begin;

alter table leads disable trigger trg_leads_before_write;
alter table leads disable trigger trg_leads_after_write;

do $$
declare
  v_broker_id uuid;
  v_admin_id uuid;
  v_open_ids uuid[];
  v_won_id uuid;
  v_lost_id uuid;
  v_open_depth int;
  v_path_ids uuid[];
  r record;
  v_lead_id uuid;
  v_org_id uuid;
  v_n int;
  v_t0 timestamptz;
  v_t1 timestamptz;
  v_step interval;
  v_prev_stage_id uuid;
  v_final_stage_id uuid;
  v_need_created timestamptz;
  v_new_stage_id uuid;
  i int;
begin
  if exists (select 1 from leads where display_name = 'Festival Norte Productions') then
    raise notice 'Los prospectos de demo ya existen (se detectó "Festival Norte Productions"); no se insertó nada nuevo.';
    return;
  end if;

  select id into v_broker_id from profiles where role = 'broker' order by created_at limit 1;
  if v_broker_id is null then
    raise exception 'No hay ningún profile con role = broker todavía — crea uno primero en Admin > Brokers.';
  end if;

  select id into v_admin_id from profiles where role = 'superadmin' order by created_at limit 1;

  select array_agg(id order by sort_order) into v_open_ids from lead_pipeline_stages where stage_type = 'open';
  select id into v_won_id from lead_pipeline_stages where stage_type = 'won' order by sort_order limit 1;
  select id into v_lost_id from lead_pipeline_stages where stage_type = 'lost' order by sort_order limit 1;

  -- Si al pipeline le falta alguna de estas (lo editaste y ya no queda
  -- ninguna etapa de ese tipo), se agrega una nueva al final en vez de
  -- fallar — no toca ni reordena las etapas que ya tenías.
  if v_open_ids is null or array_length(v_open_ids, 1) = 0 then
    insert into lead_pipeline_stages (name, stage_type, color, sort_order)
    values ('Lead', 'open', '#94a3b8', (select coalesce(max(sort_order), -1) + 1 from lead_pipeline_stages))
    returning id into v_new_stage_id;
    v_open_ids := array[v_new_stage_id];
    raise notice 'No había ninguna etapa "open" — se agregó "Lead" al final del pipeline.';
  end if;

  if v_won_id is null then
    insert into lead_pipeline_stages (name, stage_type, color, sort_order)
    values ('Ganado', 'won', '#22c55e', (select coalesce(max(sort_order), -1) + 1 from lead_pipeline_stages))
    returning id into v_won_id;
    raise notice 'No había ninguna etapa "won" — se agregó "Ganado" al final del pipeline.';
  end if;

  if v_lost_id is null then
    insert into lead_pipeline_stages (name, stage_type, color, sort_order)
    values ('Perdido', 'lost', '#ef4444', (select coalesce(max(sort_order), -1) + 1 from lead_pipeline_stages))
    returning id into v_lost_id;
    raise notice 'No había ninguna etapa "lost" — se agregó "Perdido" al final del pipeline.';
  end if;

  -- stage_kind/open_depth describen qué tan lejos llegó cada prospecto:
  -- 'open' + N = se quedó en la N-ésima etapa abierta (1 = la primera);
  -- 'won'/'lost' + N = pasó por las primeras N etapas abiertas antes de
  -- cerrarse. open_depth se recorta al número real de etapas abiertas que
  -- tengas configuradas, así que es seguro aunque hayan cambiado.
  for r in
    select * from (values
      ('Festival Norte Productions',    'Laura Méndez',    'laura@festivalnorte.mx',     '811-200-1001', 'won',  4, 'approved',       true,  58, null),
      ('Arena Sonora Eventos',          'Pedro Villa',      'pedro@arenasonora.mx',       '811-200-1002', 'won',  4, 'approved',       true,  51, null),
      ('Vive Music Group',              'Ana Torres',       'ana@vivemusic.mx',           '811-200-1003', 'won',  4, 'approved',       false, 45, null),
      ('Costa Fest Organización',       'Jorge Salinas',    'jorge@costafest.mx',         '811-200-1004', 'open', 4, 'approved',       true,  40, null),
      ('Metrópoli Live',                'Diana Ruiz',       'diana@metropolilive.mx',     '811-200-1005', 'open', 4, 'approved',       true,  37, null),
      ('Puerta Norte Shows',            'Hugo Delgado',     'hugo@puertanorte.mx',        '811-200-1006', 'open', 4, 'approved',       false, 33, null),
      ('Zona Centro Promotora',         'Paola Ibarra',     'paola@zonacentro.mx',        '811-200-1007', 'open', 3, 'approved',       true,  30, null),
      ('Horizonte Eventos',             'Sergio Ponce',     'sergio@horizonteeventos.mx', '811-200-1008', 'open', 3, 'approved',       true,  28, null),
      ('Colectivo Arena',               'Mariana Cruz',     'mariana@colectivoarena.mx',  '811-200-1009', 'open', 3, 'approved',       false, 25, null),
      ('Sonido Urbano Live',            'Iván Castillo',    'ivan@sonidourbano.mx',       '811-200-1010', 'open', 3, 'approved',       true,  22, null),
      ('Frontera Entretenimiento',      'Gabriela Soto',    'gabriela@fronteraent.mx',    '811-200-1011', 'open', 2, 'approved',       true,  20, null),
      ('Luna Llena Producciones',       'Raúl Navarro',     'raul@lunallena.mx',          '811-200-1012', 'open', 2, 'approved',       true,  18, null),
      ('Altavoz Group',                 'Fernanda Rico',    'fernanda@altavozgroup.mx',   '811-200-1013', 'open', 2, 'approved',       false, 16, null),
      ('Nocturna Productions',          'Luis Barrera',     'luis@nocturnaprod.mx',       '811-200-1014', 'open', 2, 'approved',       true,  14, null),
      ('Ritmo Mayor Eventos',           'Carla Espinoza',   'carla@ritmomayor.mx',        '811-200-1015', 'open', 1, 'approved',       true,  12, null),
      ('Vértigo Live Entertainment',    'Oscar Medina',     'oscar@vertigolive.mx',       '811-200-1016', 'open', 1, 'approved',       true,  10, null),
      ('Clúster Festivales',            'Daniela Prado',    'daniela@clusterfest.mx',     '811-200-1017', 'open', 1, 'approved',       false, 9,  null),
      ('Rumbo Norte Entretenimiento',   'Tomás Fuentes',    'tomas@rumbonorte.mx',        '811-200-1018', 'open', 1, 'approved',       true,  7,  null),
      ('Épica Shows',                   'Valeria Gómez',    'valeria@epicashows.mx',      '811-200-1019', 'open', 1, 'approved',       true,  5,  null),
      ('Pulso Urbano Eventos',          'Mauricio León',    'mauricio@pulsourbano.mx',    '811-200-1020', 'lost', 2, 'approved',       true,  35, 'Se fue con la competencia'),
      ('Estrella Fugaz Producciones',   'Camila Ortiz',     'camila@estrellafugaz.mx',    '811-200-1021', 'lost', 2, 'approved',       false, 29, 'Presupuesto insuficiente'),
      ('Bravo Live Eventos',            'Ricardo Peña',     'ricardo@bravolive.mx',       '811-200-1022', 'open', 1, 'pending_review', true,  3,  null),
      ('Cumbre Norte Producciones',     'Ximena Reyes',     'ximena@cumbrenorte.mx',      '811-200-1023', 'open', 1, 'pending_review', true,  2,  null),
      ('Eco Fest Group',                'Andrés Molina',    'andres@ecofestgroup.mx',     '811-200-1024', 'open', 1, 'pending_review', true,  1,  null),
      ('Marejada Entretenimiento',      'Natalia Vega',     'natalia@marejadaent.mx',     '811-200-1025', 'open', 1, 'rejected',       true,  15, 'Datos de contacto inválidos')
    ) as t(company, contact, email, phone, stage_kind, open_depth, review_status, has_broker, days_ago, rejection_reason)
  loop
    v_t0 := now() - (r.days_ago || ' days')::interval;
    v_t1 := case
      when r.review_status = 'approved' and (r.stage_kind <> 'open' or r.open_depth > 1)
        then v_t0 + (greatest(r.days_ago - 1, 1) || ' days')::interval
      else v_t0
    end;

    -- Camino recorrido: si nunca fue aprobado, se quedó en la primera etapa abierta.
    v_open_depth := least(r.open_depth, array_length(v_open_ids, 1));
    if r.review_status <> 'approved' then
      v_open_depth := 1;
    end if;

    v_path_ids := v_open_ids[1:v_open_depth];
    if r.review_status = 'approved' and r.stage_kind = 'won' then
      v_path_ids := v_path_ids || v_won_id;
    elsif r.review_status = 'approved' and r.stage_kind = 'lost' then
      v_path_ids := v_path_ids || v_lost_id;
    end if;

    v_n := array_length(v_path_ids, 1);
    v_final_stage_id := v_path_ids[v_n];

    insert into leads (display_name, custom_fields, stage_id, broker_profile_id, review_status, rejection_reason, created_at, updated_at)
    values (
      r.company,
      jsonb_build_object('company_name', r.company, 'contact_name', r.contact, 'contact_email', r.email, 'contact_phone', r.phone, 'notes', 'Prospecto de demostración'),
      v_final_stage_id,
      case when r.has_broker then v_broker_id else null end,
      r.review_status,
      r.rejection_reason,
      v_t0,
      v_t1
    )
    returning id into v_lead_id;

    v_step := case when v_n > 1 then (v_t1 - v_t0) / (v_n - 1) else interval '0' end;
    v_prev_stage_id := null;
    for i in 1..v_n loop
      insert into lead_stage_history (lead_id, from_stage_id, to_stage_id, changed_at)
      values (v_lead_id, v_prev_stage_id, v_path_ids[i], v_t0 + v_step * (i - 1));
      v_prev_stage_id := v_path_ids[i];
    end loop;

    -- Si llegó a "won", crea también la organización convertida (mismo
    -- efecto que el trigger real) para que aparezca en Admin > Organizaciones.
    if r.stage_kind = 'won' and r.review_status = 'approved' then
      insert into organizations (name, contact_name, contact_email, contact_phone)
      values (r.company, r.contact, r.email, r.phone)
      returning id into v_org_id;

      update leads set converted_organization_id = v_org_id where id = v_lead_id;
    end if;

    -- Necesidades de ejemplo en los prospectos del broker que ya avanzaron
    -- más allá de la primera etapa (algunas resueltas, para ver "hits").
    if r.has_broker and r.review_status = 'approved' and (r.stage_kind <> 'open' or r.open_depth > 1) then
      v_need_created := v_t0 + ((r.days_ago / 2) || ' days')::interval;
      insert into lead_needs (lead_id, description, status, created_by, resolved_by, resolved_at, created_at)
      values (
        v_lead_id,
        'Falta confirmar aforo y fecha tentativa del evento',
        case when r.days_ago > 20 then 'resolved' else 'open' end,
        v_broker_id,
        case when r.days_ago > 20 then coalesce(v_admin_id, v_broker_id) else null end,
        case when r.days_ago > 20 then v_need_created + interval '3 days' else null end,
        v_need_created
      );
    end if;
  end loop;

  raise notice 'Se crearon 25 prospectos de demostración.';
end $$;

alter table leads enable trigger trg_leads_before_write;
alter table leads enable trigger trg_leads_after_write;

commit;
