import { supabase } from './supabaseClient';
import { AuthUser, UserRole } from '../context/AuthContext';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Organization {
    id: string;
    name: string;
    legalName: string;
    rfc: string;
    address: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    feePercentage: number;
    paymentTerms: number;
    contractNotes?: string;
    maxEventsPerMonth?: number | null;
    // courtesyTicketsPerEvent solo se usa cuando courtesyMode='fixed';
    // courtesyPercentage solo cuando courtesyMode='percentage' (% del aforo
    // de cada evento). null en la que esté activa según el modo = sin
    // límite — nunca "cero". Cambiar de modo no borra el otro valor.
    courtesyTicketsPerEvent?: number | null;
    courtesyMode: 'fixed' | 'percentage';
    courtesyPercentage: number | null;
    taquillaFeePercentage?: number | null;
    // Fee de plataforma (%) para boletos vendidos dentro de la ventana de
    // preventa de cada evento, sin importar el canal. null = usa
    // feePercentage general (mismo patrón que taquillaFeePercentage).
    // preventaDurationValue/Unit definen esa ventana (hacia atrás desde
    // events.generalSaleDate) — ambos van siempre juntos, null+null o los
    // dos con valor (ver CHECK preventa_duration_consistent en la BD).
    preventaFeePercentage?: number | null;
    preventaDurationValue?: number | null;
    preventaDurationUnit?: 'hours' | 'days' | 'weeks' | 'months' | null;
    // Minutes a pending online order keeps seats/inventory reserved before
    // being lazily released back to public sale. Never applies to courtesy
    // or taquilla orders — those never enter a pending state.
    reservationHoldMinutes: number;
    status: 'active' | 'pending' | 'suspended';
    createdAt: string;
}

export interface TicketType {
    id: string;
    name: string;
    description: string | null;
    price: number;
    capacity: number;
    sold: number;
    hasSeatMap: boolean;
}

export interface EventRecord {
    id: string;
    organizationId: string;
    name: string;
    description: string | null;
    category: string | null;
    venueId: string;
    venueName: string;
    date: string;
    status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
    ticketTypes: TicketType[];
    hasSeatMap: boolean;
    imageUrl: string | null;
    // Fecha en que arranca la venta general (fee normal). Si el contrato
    // de la organización tiene preventa configurada (Organization.preventaDuration*),
    // la ventana [generalSaleDate - duración, generalSaleDate) es preventa
    // (fee de preventa, cualquier canal). null = sin restricción, venta
    // abierta siempre.
    generalSaleDate: string | null;
    // null = este evento ES el show (padre, y también una función real con
    // su propia fecha/boletos). Con valor = esta fila es una función
    // adicional de ese show. name/description/category/imageUrl de una
    // función-hija siempre coinciden con los del padre (se heredan al
    // crearse y su edición directa está bloqueada a nivel de DB — ver
    // 0048_event_series_and_gallery.sql).
    seriesParentId: string | null;
    eventTime: string | null;
    doorsTime: string | null;
}

export interface EventImage {
    id: string;
    url: string;
    sortOrder: number;
}

export interface VenueRecord {
    id: string;
    name: string;
    address: string | null;
    city: string | null;
}

// Una fecha/función concreta dentro de un show, tal como se muestra en el
// selector de fecha de la página pública de preview.
export interface EventFunctionSummary {
    id: string;
    date: string;
    eventTime: string | null;
    status: EventRecord['status'];
    venueName: string;
    priceFrom: number | null;
    soldOut: boolean;
}

// Un show agrupado (padre + todas sus funciones), para los listados
// públicos (home, /events) — una sola tarjeta por show, nunca una por
// función.
export interface EventSeriesSummary {
    id: string; // id del evento padre
    organizationId: string;
    name: string;
    description: string | null;
    category: string | null;
    coverImageUrl: string | null;
    images: EventImage[];
    priceFrom: number | null;
    nextDate: string | null;
    nextVenueName: string;
    status: EventRecord['status'];
    // Vendido/aforo agregado de todas las funciones del show — usado para
    // mostrar un badge de urgencia ("Agotándose") en los listados públicos.
    soldRatio: number;
    functions: EventFunctionSummary[];
}

// Un show con el detalle completo de cada función (ticketTypes incluidos),
// para la página pública de preview.
export interface EventSeriesDetail {
    id: string; // id del evento padre
    organizationId: string;
    name: string;
    description: string | null;
    category: string | null;
    images: EventImage[];
    functions: EventRecord[];
}

export interface SeatRecord {
    id: string;
    ticketTypeId: string;
    section: string | null;
    rowLabel: string;
    seatNumber: string;
    rowIndex: number;
    colIndex: number;
    status: 'available' | 'held' | 'reserved' | 'sold';
}

export interface TicketRecord {
    id: string;
    orderId: string;
    ticketTypeId: string;
    ticketTypeName: string;
    unitPrice: number;
    status: 'valid' | 'used' | 'cancelled';
    seatLabel: string | null;
    refundedAt: string | null;
    customerName: string;
    customerEmail: string;
    orderTotal: number;
    createdAt: string;
}

export interface MyTicketRecord {
    id: string;
    orderId: string;
    status: 'valid' | 'used' | 'cancelled';
    qrCode: string;
    ticketTypeName: string;
    unitPrice: number;
    seatLabel: string | null;
    eventId: string;
    eventName: string;
    eventDate: string;
    eventCategory: string | null;
    eventImageUrl: string | null;
    venueName: string;
    createdAt: string;
}

export interface BrokerContract {
    id: string;
    brokerProfileId: string;
    organizationId: string;
    organizationName: string;
    commissionBasis: 'ticket_revenue' | 'platform_fee';
    commissionPercentage: number;
    notes: string | null;
    createdAt: string;
}

export interface BrokerTransaction {
    orderId: string;
    organizationId: string;
    organizationName: string;
    eventId: string;
    eventName: string;
    eventDate: string;
    paidAt: string;
    salesChannel: 'online' | 'taquilla';
    commissionBasis: 'ticket_revenue' | 'platform_fee';
    commissionPercentage: number;
    commissionAmount: number;
}

// Pipeline de ventas del super admin: tanto las etapas como los campos de un
// lead son administrables desde la UI, así que los valores de cada lead
// viven en `customFields` (jsonb en la BD) y `LeadFieldDefinition` es la
// única fuente de verdad de qué campos existen y a qué columna de
// `Organization` se mapean (ver trigger `leads_before_write` en
// 0051_sales_pipeline.sql).
export interface LeadPipelineStage {
    id: string;
    name: string;
    stageType: 'open' | 'won' | 'lost';
    color: string | null;
    sortOrder: number;
}

export type LeadFieldType = 'text' | 'textarea' | 'number' | 'email' | 'phone' | 'date' | 'select';
export type LeadOrgFieldMapping = 'name' | 'legal_name' | 'rfc' | 'address' | 'contact_name' | 'contact_email' | 'contact_phone';

export interface LeadFieldDefinition {
    id: string;
    fieldKey: string;
    label: string;
    fieldType: LeadFieldType;
    options: string[] | null;
    mapsToOrgField: LeadOrgFieldMapping | null;
    required: boolean;
    showOnCard: boolean;
    sortOrder: number;
}

export type LeadReviewStatus = 'pending_review' | 'approved' | 'rejected';

export interface Lead {
    id: string;
    displayName: string;
    stageId: string;
    customFields: Record<string, string>;
    convertedOrganizationId: string | null;
    brokerProfileId: string | null;
    reviewStatus: LeadReviewStatus;
    rejectionReason: string | null;
    createdAt: string;
    updatedAt: string;
}

// Un registro por cada vez que un lead cambia de etapa (o se crea). No se
// escribe directo desde el cliente — lo llena el trigger `leads_after_write`
// (0052_broker_leads_and_reports.sql) — es lo que permite reportes
// semanales/mensuales y el filtro "creado en X, cerrado en Y" sin depender
// de `updatedAt` (que cambia con cualquier edición del lead).
export interface LeadStageHistoryEntry {
    id: string;
    leadId: string;
    fromStageId: string | null;
    toStageId: string;
    changedAt: string;
}

// El broker captura, solo el super admin resuelve (se cuentan como "hits"
// en el reporte semanal/mensual).
export interface LeadNeed {
    id: string;
    leadId: string;
    description: string;
    status: 'open' | 'resolved';
    createdBy: string;
    resolvedBy: string | null;
    resolvedAt: string | null;
    createdAt: string;
}

export interface PromoterTerms {
    id: string;
    promoterProfileId: string;
    organizationId: string;
    organizationName: string;
    commissionPercentage: number;
    notes: string | null;
    createdAt: string;
}

export interface PromoterGoal {
    id: string;
    promoterProfileId: string;
    organizationId: string;
    periodStart: string;
    periodEnd: string;
    targetTicketCount: number;
    notes: string | null;
    createdAt: string;
}

export interface PromoterProgress {
    organizationId: string;
    organizationName: string;
    periodId: string;
    periodStart: string;
    periodEnd: string;
    targetTicketCount: number;
    ticketsSold: number;
    revenue: number;
    commissionPercentage: number | null;
    commissionEarned: number | null;
}

export type CheckInOutcome = 'ok' | 'already_used' | 'cancelled' | 'wrong_event' | 'not_found' | 'invalid_signature';

export interface CheckInResult {
    result: CheckInOutcome;
    ticketId: string | null;
    ticketTypeName: string | null;
    seatLabel: string | null;
    holderName: string | null;
    checkedInAt: string | null;
    checkedInByName: string | null;
}

export interface GateScanRecord {
    id: number;
    ticketId: string | null;
    result: CheckInOutcome;
    scannedAt: string;
    deviceId: string | null;
    scannedByName: string;
}

export interface GateManifestEntry {
    ticketId: string;
    eventId: string;
    status: 'valid' | 'used' | 'cancelled';
    ticketTypeName: string | null;
    seatLabel: string | null;
    holderName: string | null;
    allowStaticQr: boolean;
    qrHash: string | null;
}

// ─── Mapping helpers ────────────────────────────────────────────────────────

function mapLead(row: any): Lead {
    return {
        id: row.id,
        displayName: row.display_name,
        stageId: row.stage_id,
        customFields: row.custom_fields ?? {},
        convertedOrganizationId: row.converted_organization_id,
        brokerProfileId: row.broker_profile_id,
        reviewStatus: row.review_status,
        rejectionReason: row.rejection_reason,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

function mapOrganization(row: any): Organization {
    return {
        id: row.id,
        name: row.name,
        legalName: row.legal_name,
        rfc: row.rfc,
        address: row.address,
        contactName: row.contact_name,
        contactEmail: row.contact_email,
        contactPhone: row.contact_phone,
        feePercentage: Number(row.fee_percentage),
        paymentTerms: row.payment_terms,
        contractNotes: row.contract_notes ?? undefined,
        maxEventsPerMonth: row.max_events_per_month ?? null,
        courtesyTicketsPerEvent: row.courtesy_tickets_per_event ?? null,
        courtesyMode: row.courtesy_mode ?? 'fixed',
        courtesyPercentage: row.courtesy_percentage != null ? Number(row.courtesy_percentage) : null,
        taquillaFeePercentage: row.taquilla_fee_percentage != null ? Number(row.taquilla_fee_percentage) : null,
        preventaFeePercentage: row.preventa_fee_percentage != null ? Number(row.preventa_fee_percentage) : null,
        preventaDurationValue: row.preventa_duration_value ?? null,
        preventaDurationUnit: row.preventa_duration_unit ?? null,
        reservationHoldMinutes: row.reservation_hold_minutes ?? 4320,
        status: row.status,
        createdAt: row.created_at,
    };
}

function mapEvent(row: any): EventRecord {
    return {
        id: row.id,
        organizationId: row.organization_id,
        name: row.name,
        description: row.description,
        category: row.category,
        venueId: row.venue_id,
        venueName: row.venues?.name ?? '',
        date: row.event_date,
        status: row.status,
        ticketTypes: (row.event_ticket_types ?? []).map((t: any) => ({
            id: t.id,
            name: t.name,
            description: t.description,
            price: Number(t.price),
            capacity: t.capacity,
            sold: t.sold,
            hasSeatMap: t.has_seat_map,
        })),
        // True if ANY ticket type has a seat map — used only where a
        // per-event summary is useful (e.g. showing the "seat map" button).
        // Checkout/taquilla must branch per ticket type, not on this,
        // since a single event can mix seat-mapped and quantity-based types.
        hasSeatMap: (row.event_ticket_types ?? []).some((t: any) => t.has_seat_map),
        imageUrl: row.image_url ?? null,
        generalSaleDate: row.general_sale_date ?? null,
        seriesParentId: row.series_parent_id ?? null,
        eventTime: row.event_time ?? null,
        doorsTime: row.doors_time ?? null,
    };
}

function eventToFunctionSummary(e: EventRecord): EventFunctionSummary {
    // Los tipos de cortesía (precio $0) no se ofrecen al público -- se
    // excluyen tanto del precio mostrado como de la disponibilidad, para
    // que "desde $X" y "agotado" reflejen solo lo que de verdad se vende.
    const sellable = e.ticketTypes.filter((t) => t.price > 0);
    const prices = sellable.map((t) => t.price);
    const soldOut = sellable.length === 0 || sellable.every((t) => t.sold >= t.capacity);
    return {
        id: e.id,
        date: e.date,
        eventTime: e.eventTime,
        status: e.status,
        venueName: e.venueName,
        priceFrom: prices.length > 0 ? Math.min(...prices) : null,
        soldOut,
    };
}

async function getEventImagesByParents(parentIds: string[]): Promise<Map<string, EventImage[]>> {
    const { data, error } = await supabase
        .from('event_images')
        .select('id, event_id, url, sort_order')
        .in('event_id', parentIds)
        .order('sort_order');
    if (error) throw error;
    const map = new Map<string, EventImage[]>();
    for (const row of data ?? []) {
        const list = map.get(row.event_id) ?? [];
        list.push({ id: row.id, url: row.url, sortOrder: row.sort_order });
        map.set(row.event_id, list);
    }
    return map;
}

function mapSeat(row: any): SeatRecord {
    return {
        id: row.id,
        ticketTypeId: row.ticket_type_id,
        section: row.section,
        rowLabel: row.row_label,
        seatNumber: row.seat_number,
        rowIndex: row.row_index,
        colIndex: row.col_index,
        status: row.status,
    };
}

const EVENT_SELECT = 'id, organization_id, name, description, category, venue_id, event_date, event_time, doors_time, status, image_url, general_sale_date, series_parent_id, venues(name), event_ticket_types(id, name, description, price, capacity, sold, has_seat_map)';

// ─── Sales time-series bucketing helpers (getOrganizationSalesDetail) ─────────
// A bare `new Date('2026-08-30')` parses as UTC midnight per the ECMAScript
// spec, not local midnight — for a Mexico-based org owner that silently drops
// the first few hours of that calendar day from a "Desde"/"Hasta" filter.
// Splitting the string and using the numeric Date constructor forces local
// midnight, matching the calendar day the org owner actually picked.
function localDayBoundaryIso(dateStr: string, offsetDays = 0): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d + offsetDays, 0, 0, 0, 0).toISOString();
}
// dateFrom/dateTo llegan en dos formatos posibles: "YYYY-MM-DD" (los presets
// "Este mes"/"Últimos 30 días", que nunca llevan hora) o
// "YYYY-MM-DDTHH:mm" (el filtro "Personalizado", un <input type="datetime-local">
// que sí la lleva). Un string con 'T' ya es un instante exacto — a diferencia
// del caso solo-fecha, aquí no se redondea a límite de día: se usa tal cual,
// como hora local (mismo comportamiento del constructor Date con time
// component presente, a diferencia de un date-only que el spec trata como UTC).
function parseFilterBoundary(dateStr: string): Date {
    if (dateStr.includes('T')) return new Date(dateStr);
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
}
function dayKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dayLabel(d: Date): string {
    return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }); // "24 ago"
}
function mondayOf(d: Date): Date {
    const day = d.getDay(); // 0=domingo..6=sábado
    const diff = (day === 0 ? -6 : 1) - day;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
}
function weekLabel(monday: Date): string {
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    const sameMonth = monday.getMonth() === sunday.getMonth();
    const start = monday.toLocaleDateString('es-MX', { day: 'numeric', month: sameMonth ? undefined : 'short' });
    const end = sunday.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    return `${start}-${end}`; // "24-30 ago"
}
function monthKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function monthLabel(d: Date): string {
    // Siempre incluye el año — un rango "Todo" puede cruzar años, y "ago" solo
    // confundiría agosto 2025 con agosto 2026.
    return d.toLocaleDateString('es-MX', { month: 'short', year: '2-digit' }); // "ago 26"
}

type SalesGranularity = 'day' | 'week' | 'month';
interface BucketBreakdown { online: number; taquillaDirecto: number; promotor: number; preventa: number; cortesia: number; }
interface SalesBucket { key: string; bucketLabel: string; bucketStart: string; ticketsSold: number; revenue: number; breakdown: BucketBreakdown; }

export interface OrganizationSalesDetail {
    // breakdown por bucket: mismas categorías que el total (ver abajo),
    // para poder graficar barras apiladas por canal en el tiempo — sin esto
    // la gráfica de "Ventas en el periodo" no puede distinguir taquilla
    // directo de promotor dentro de un mismo periodo.
    series: { bucketLabel: string; bucketStart: string; ticketsSold: number; revenue: number; breakdown: BucketBreakdown }[];
    totalTicketsSold: number;
    totalRevenue: number;
    revenueOnline: number;
    revenueTaquilla: number;
    // Revenue de órdenes marcadas is_preventa=true (snapshot fijado por el
    // RPC al momento de la venta) — YA EXCLUIDO de revenueOnline/revenueTaquilla
    // (ver getOrganizationSalesDetail) para que totalProfit pueda aplicar el
    // fee de preventa sin duplicar el fee online/taquilla sobre ese mismo
    // revenue. Invariante: totalRevenue === revenueOnline + revenueTaquilla + revenuePreventa.
    revenuePreventa: number;
    peak: { bucketLabel: string; ticketsSold: number } | null;
    // online/taquillaDirecto/promotor/cortesia son mutuamente excluyentes
    // (precedencia cortesía > online > promotor > taquillaDirecto, sin
    // cambios respecto a antes de preventa — ver clasificación en
    // getOrganizationSalesDetail). cortesia no lleva revenue: por
    // definición price===0, siempre sería 0.
    // breakdown.preventa es una CAPA INFORMATIVA SUPERPUESTA, no una 5ta
    // categoría exclusiva: un boleto de preventa vendido en línea cuenta
    // TANTO en breakdown.online como en breakdown.preventa (con
    // breakdown.preventa.online incrementado) — así un promotor que vende
    // durante la ventana de preventa se sigue contando en breakdown.promotor
    // y en promoterRevenueById (su comisión no depende de si hubo preventa),
    // y además queda reflejado en breakdown.preventa para saber cuánto de
    // "en línea"/"taquilla directo" fue en realidad preventa.
    breakdown: {
        online: { count: number; revenue: number };
        taquillaDirecto: { count: number; revenue: number };
        promotor: { count: number; revenue: number };
        preventa: { count: number; revenue: number; online: number; taquilla: number };
        cortesia: { count: number };
    };
    // Revenue de canal "promotor" desglosado por profile_id individual (no
    // solo el agregado de breakdown.promotor) — necesario porque cada
    // promotor puede tener un % de comisión distinto (promoter_terms), así
    // que calcular la comisión total requiere revenue por promotor, no un
    // solo número combinado.
    promoterRevenueById: Record<string, number>;
}

// ─── Data Service ─────────────────────────────────────────────────────────────
export const dataService = {
    // Organizations
    async getOrganizations(): Promise<Organization[]> {
        const { data, error } = await supabase.from('organizations').select('*').order('created_at');
        if (error) throw error;
        return (data ?? []).map(mapOrganization);
    },

    async createOrganization(org: {
        name: string; legalName: string; rfc: string; address: string;
        contactName: string; contactEmail: string; contactPhone: string; feePercentage: number;
        paymentTerms: number; contractNotes?: string;
    }): Promise<Organization> {
        const { data, error } = await supabase
            .from('organizations')
            .insert({
                name: org.name,
                legal_name: org.legalName,
                rfc: org.rfc,
                address: org.address,
                contact_name: org.contactName,
                contact_email: org.contactEmail,
                contact_phone: org.contactPhone,
                fee_percentage: org.feePercentage,
                payment_terms: org.paymentTerms,
                contract_notes: org.contractNotes ?? null,
            })
            .select('*')
            .single();
        if (error) throw error;
        return mapOrganization(data);
    },

    async updateOrganizationFee(id: string, fee: number): Promise<void> {
        const { error } = await supabase.from('organizations').update({ fee_percentage: fee }).eq('id', id);
        if (error) throw error;
    },

    async updateOrganizationDetails(id: string, input: {
        name: string;
        legalName: string;
        rfc: string;
        address: string;
        contactName: string;
        contactEmail: string;
        contactPhone: string;
    }): Promise<void> {
        const { error } = await supabase
            .from('organizations')
            .update({
                name: input.name,
                legal_name: input.legalName,
                rfc: input.rfc,
                address: input.address,
                contact_name: input.contactName,
                contact_email: input.contactEmail,
                contact_phone: input.contactPhone,
            })
            .eq('id', id);
        if (error) throw error;
    },

    async updateOrganizationContract(id: string, input: {
        feePercentage: number;
        paymentTerms: number;
        contractNotes?: string;
        maxEventsPerMonth?: number | null;
        courtesyTicketsPerEvent?: number | null;
        courtesyMode: 'fixed' | 'percentage';
        courtesyPercentage?: number | null;
        taquillaFeePercentage?: number | null;
        // preventaDurationValue/Unit deben ir siempre juntos (null+null o
        // ambos con valor) — replica en el frontend el mismo criterio que
        // el CHECK preventa_duration_consistent de la BD.
        preventaFeePercentage?: number | null;
        preventaDurationValue?: number | null;
        preventaDurationUnit?: 'hours' | 'days' | 'weeks' | 'months' | null;
        reservationHoldMinutes: number;
    }): Promise<void> {
        const { error } = await supabase
            .from('organizations')
            .update({
                fee_percentage: input.feePercentage,
                payment_terms: input.paymentTerms,
                contract_notes: input.contractNotes ?? null,
                max_events_per_month: input.maxEventsPerMonth ?? null,
                courtesy_tickets_per_event: input.courtesyTicketsPerEvent ?? null,
                courtesy_mode: input.courtesyMode,
                courtesy_percentage: input.courtesyPercentage ?? null,
                taquilla_fee_percentage: input.taquillaFeePercentage ?? null,
                preventa_fee_percentage: input.preventaFeePercentage ?? null,
                preventa_duration_value: input.preventaDurationValue ?? null,
                preventa_duration_unit: input.preventaDurationUnit ?? null,
                reservation_hold_minutes: input.reservationHoldMinutes,
            })
            .eq('id', id);
        if (error) throw error;
    },

    // Events
    async getEvents(): Promise<EventRecord[]> {
        const { data, error } = await supabase.from('events').select(EVENT_SELECT).order('event_date');
        if (error) throw error;
        return (data ?? []).map(mapEvent);
    },

    async getEventsByOrganization(orgId: string): Promise<EventRecord[]> {
        const { data, error } = await supabase
            .from('events')
            .select(EVENT_SELECT)
            .eq('organization_id', orgId)
            .order('event_date');
        if (error) throw error;
        return (data ?? []).map(mapEvent);
    },

    async getEventById(id: string): Promise<EventRecord | null> {
        const { data, error } = await supabase.from('events').select(EVENT_SELECT).eq('id', id).single();
        if (error) return null;
        return mapEvent(data);
    },

    // Agrupa eventos (funciones) por show para los listados públicos: cada
    // show (series_parent_id null) aparece como UNA sola entrada, con sus
    // funciones/fechas anidadas, en vez de una tarjeta duplicada por fecha.
    async getPublicEventSeries(): Promise<EventSeriesSummary[]> {
        const events = await dataService.getEvents();
        const parentIds = events.filter((e) => e.seriesParentId === null).map((e) => e.id);
        const images = parentIds.length > 0 ? await getEventImagesByParents(parentIds) : new Map<string, EventImage[]>();

        const groups = new Map<string, EventRecord[]>();
        for (const e of events) {
            const key = e.seriesParentId ?? e.id;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key)!.push(e);
        }

        const series: EventSeriesSummary[] = [];
        for (const [parentId, members] of groups) {
            const parent = members.find((m) => m.id === parentId) ?? members[0];
            const functions = members
                .slice()
                .sort((a, b) => a.date.localeCompare(b.date))
                .map(eventToFunctionSummary);
            const pricesFrom = functions.map((f) => f.priceFrom).filter((p): p is number => p !== null);
            const upcoming = functions.filter((f) => f.status === 'upcoming');
            const next = (upcoming.length > 0 ? upcoming : functions)[0] ?? null;
            const allTypes = members.flatMap((m) => m.ticketTypes);
            const totalCapacity = allTypes.reduce((s, t) => s + t.capacity, 0);
            const totalSold = allTypes.reduce((s, t) => s + t.sold, 0);

            series.push({
                id: parentId,
                organizationId: parent.organizationId,
                name: parent.name,
                description: parent.description,
                category: parent.category,
                coverImageUrl: parent.imageUrl,
                images: images.get(parentId) ?? [],
                priceFrom: pricesFrom.length > 0 ? Math.min(...pricesFrom) : null,
                nextDate: next?.date ?? null,
                nextVenueName: next?.venueName ?? parent.venueName,
                status: upcoming.length > 0 ? 'upcoming' : parent.status,
                soldRatio: totalCapacity > 0 ? totalSold / totalCapacity : 0,
                functions,
            });
        }
        return series.sort((a, b) => (a.nextDate ?? '').localeCompare(b.nextDate ?? ''));
    },

    // Resuelve el show completo (padre + todas sus funciones + galería) a
    // partir de CUALQUIER id de función (padre o hija) — robusto ante
    // enlaces directos a una fecha específica.
    async getEventSeriesDetail(anyEventId: string): Promise<EventSeriesDetail | null> {
        const { data: anchor, error: anchorError } = await supabase
            .from('events')
            .select('id, series_parent_id')
            .eq('id', anyEventId)
            .single();
        if (anchorError || !anchor) return null;
        const parentId: string = anchor.series_parent_id ?? anchor.id;

        const { data: rows, error: rowsError } = await supabase
            .from('events')
            .select(EVENT_SELECT)
            .or(`id.eq.${parentId},series_parent_id.eq.${parentId}`)
            .order('event_date');
        if (rowsError) throw rowsError;

        const functions = (rows ?? []).map(mapEvent);
        const parent = functions.find((f) => f.id === parentId);
        if (!parent) return null;

        const images = await getEventImagesByParents([parentId]);

        return {
            id: parentId,
            organizationId: parent.organizationId,
            name: parent.name,
            description: parent.description,
            category: parent.category,
            images: images.get(parentId) ?? [],
            functions,
        };
    },

    // Shows propios de la organización (series_parent_id null) — para el
    // selector "a qué show le agrego una función" en el panel.
    async getShowsByOrganization(orgId: string): Promise<EventRecord[]> {
        const { data, error } = await supabase
            .from('events')
            .select(EVENT_SELECT)
            .eq('organization_id', orgId)
            .is('series_parent_id', null)
            .order('event_date');
        if (error) throw error;
        return (data ?? []).map(mapEvent);
    },

    // Estado de venta (preventa / venta general) por evento — vía RPC
    // security definer porque depende de organizations.preventa_duration_*,
    // una tabla con RLS restringida a miembros de la organización (ver
    // 0050_event_sale_status.sql). Usado por el buscador público para
    // mostrar el badge "Preventa".
    async getSaleStatus(eventIds: string[]): Promise<Map<string, { isPreventa: boolean; onSale: boolean }>> {
        const map = new Map<string, { isPreventa: boolean; onSale: boolean }>();
        if (eventIds.length === 0) return map;
        const { data, error } = await supabase.rpc('get_events_sale_status', { p_event_ids: eventIds });
        if (error) throw error;
        for (const row of data ?? []) {
            map.set(row.event_id, { isPreventa: row.is_preventa, onSale: row.on_sale });
        }
        return map;
    },

    async getVenuesByOrganization(orgId: string): Promise<VenueRecord[]> {
        const { data, error } = await supabase
            .from('venues')
            .select('id, name, address, city')
            .eq('organization_id', orgId)
            .order('name');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            name: row.name,
            address: row.address ?? null,
            city: row.city ?? null,
        }));
    },

    async createEvent(input: {
        organizationId: string;
        name: string;
        description: string;
        category: string;
        venueName: string;
        venueAddress: string;
        date: string;
        time?: string;
        doorsTime?: string;
        instructions?: string;
        imageUrls: string[];
        // Opcional: fecha en que arranca la venta general. Si el contrato
        // de la organización tiene preventa configurada, la ventana previa
        // se calcula automáticamente a partir de esta fecha (ver RPCs
        // create_order_and_tickets/reserve_order). null = venta abierta sin
        // restricción, igual que hoy.
        generalSaleDate?: string | null;
        ticketTypes: { name: string; description?: string; price: number; capacity: number; hasSeatMap: boolean }[];
    }): Promise<EventRecord> {
        const { data: venue, error: venueError } = await supabase
            .from('venues')
            .insert({ organization_id: input.organizationId, name: input.venueName, address: input.venueAddress })
            .select('*')
            .single();
        if (venueError) throw venueError;

        const { data: event, error: eventError } = await supabase
            .from('events')
            .insert({
                organization_id: input.organizationId,
                venue_id: venue.id,
                name: input.name,
                description: input.description,
                category: input.category,
                event_date: input.date,
                event_time: input.time ?? null,
                doors_time: input.doorsTime ?? null,
                instructions: input.instructions,
                general_sale_date: input.generalSaleDate ?? null,
            })
            .select('*')
            .single();
        if (eventError) throw eventError;

        const { error: typesError } = await supabase.from('event_ticket_types').insert(
            input.ticketTypes.map((t, i) => ({
                event_id: event.id,
                name: t.name,
                description: t.description ?? null,
                price: t.price,
                capacity: t.capacity,
                has_seat_map: t.hasSeatMap,
                sort_order: i,
            }))
        );
        if (typesError) throw typesError;

        if (input.imageUrls.length > 0) {
            await dataService.addEventImages(event.id, input.imageUrls);
        }

        const created = await dataService.getEventById(event.id);
        if (!created) throw new Error('Failed to load created event');
        return created;
    },

    // Agrega una función/fecha adicional a un show ya existente.
    // name/description/category/imageUrl se heredan del padre vía trigger
    // de DB (events_before_insert_series) — no se envían aquí.
    async addEventFunction(input: {
        seriesParentId: string;
        organizationId: string;
        venueId?: string;
        newVenue?: { name: string; address: string; city?: string };
        date: string;
        time?: string;
        doorsTime?: string;
        generalSaleDate?: string | null;
        ticketTypes: { name: string; description?: string; price: number; capacity: number; hasSeatMap: boolean }[];
    }): Promise<EventRecord> {
        let venueId = input.venueId;
        if (!venueId) {
            if (!input.newVenue) throw new Error('venueId o newVenue son requeridos');
            const { data: venue, error: venueError } = await supabase
                .from('venues')
                .insert({
                    organization_id: input.organizationId,
                    name: input.newVenue.name,
                    address: input.newVenue.address,
                    city: input.newVenue.city ?? null,
                })
                .select('*')
                .single();
            if (venueError) throw venueError;
            venueId = venue.id;
        }

        const { data: event, error: eventError } = await supabase
            .from('events')
            .insert({
                organization_id: input.organizationId,
                venue_id: venueId,
                series_parent_id: input.seriesParentId,
                event_date: input.date,
                event_time: input.time ?? null,
                doors_time: input.doorsTime ?? null,
                general_sale_date: input.generalSaleDate ?? null,
            })
            .select('*')
            .single();
        if (eventError) throw eventError;

        const { error: typesError } = await supabase.from('event_ticket_types').insert(
            input.ticketTypes.map((t, i) => ({
                event_id: event.id,
                name: t.name,
                description: t.description ?? null,
                price: t.price,
                capacity: t.capacity,
                has_seat_map: t.hasSeatMap,
                sort_order: i,
            }))
        );
        if (typesError) throw typesError;

        const created = await dataService.getEventById(event.id);
        if (!created) throw new Error('Failed to load created event function');
        return created;
    },

    // Agregar un tipo de boleto a un evento YA EXISTENTE — antes de esto
    // event_ticket_types solo se insertaba una vez, en createEvent(), lo que
    // hacía imposible crear después un tipo de cortesía ($0) sin rehacer el
    // evento. RLS ya lo permite (0018_org_membership_rls.sql: la policy de
    // INSERT no distingue eventos nuevos de existentes, solo verifica que el
    // caller administre la organización).
    async createEventTicketType(input: {
        eventId: string;
        name: string;
        description?: string;
        price: number;
        capacity: number;
        hasSeatMap: boolean;
    }): Promise<void> {
        const { count } = await supabase
            .from('event_ticket_types')
            .select('*', { count: 'exact', head: true })
            .eq('event_id', input.eventId);
        const { error } = await supabase.from('event_ticket_types').insert({
            event_id: input.eventId,
            name: input.name,
            description: input.description ?? null,
            price: input.price,
            capacity: input.capacity,
            has_seat_map: input.hasSeatMap,
            sort_order: count ?? 0,
        });
        if (error) throw error;
    },

    // Edición post-creación (nombre/precio/capacidad). has_seat_map
    // deliberadamente no es editable aquí — un tipo con asientos ya
    // vendidos no puede "perderlos" de forma segura sin una migración de
    // datos aparte, fuera de alcance por ahora.
    async updateEventTicketType(id: string, input: {
        name?: string;
        description?: string;
        price?: number;
        capacity?: number;
    }): Promise<void> {
        const patch: Record<string, unknown> = {};
        if (input.name !== undefined) patch.name = input.name;
        if (input.description !== undefined) patch.description = input.description;
        if (input.price !== undefined) patch.price = input.price;
        if (input.capacity !== undefined) patch.capacity = input.capacity;
        const { error } = await supabase.from('event_ticket_types').update(patch).eq('id', id);
        if (error) throw error;
    },

    // Uploads a real event cover image to the public 'event-images' storage
    // bucket and returns its public URL. Keyed by organizationId (not
    // eventId) since this runs from CreateEvent.tsx before the event exists.
    async uploadEventImage(file: File, organizationId: string): Promise<string> {
        const ext = file.name.split('.').pop() || 'jpg';
        const path = `${organizationId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from('event-images').upload(path, file, { upsert: false });
        if (error) throw error;
        const { data } = supabase.storage.from('event-images').getPublicUrl(path);
        return data.publicUrl;
    },

    async updateEvent(id: string, input: {
        name?: string; description?: string; category?: string; imageUrl?: string | null;
        generalSaleDate?: string | null; venueId?: string; date?: string;
        eventTime?: string | null; doorsTime?: string | null;
    }): Promise<void> {
        const patch: Record<string, unknown> = {};
        if (input.name !== undefined) patch.name = input.name;
        if (input.description !== undefined) patch.description = input.description;
        if (input.category !== undefined) patch.category = input.category;
        if (input.imageUrl !== undefined) patch.image_url = input.imageUrl;
        if (input.generalSaleDate !== undefined) patch.general_sale_date = input.generalSaleDate;
        if (input.venueId !== undefined) patch.venue_id = input.venueId;
        if (input.date !== undefined) patch.event_date = input.date;
        if (input.eventTime !== undefined) patch.event_time = input.eventTime;
        if (input.doorsTime !== undefined) patch.doors_time = input.doorsTime;
        const { error } = await supabase.from('events').update(patch).eq('id', id);
        if (error) throw error;
    },

    // ─── Galería de fotos (siempre sobre el evento padre) ──────────────────
    async getEventImages(eventId: string): Promise<EventImage[]> {
        const { data, error } = await supabase
            .from('event_images')
            .select('id, url, sort_order')
            .eq('event_id', eventId)
            .order('sort_order');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({ id: row.id, url: row.url, sortOrder: row.sort_order }));
    },

    // Agrega fotos a la galería y, si el show no tenía portada todavía,
    // sincroniza events.image_url con la primera (la cascada de
    // 0048_event_series_and_gallery.sql la propaga sola a las funciones hijas).
    async addEventImages(eventId: string, urls: string[]): Promise<void> {
        if (urls.length === 0) return;
        const existing = await dataService.getEventImages(eventId);
        const startOrder = existing.length;
        const { error } = await supabase.from('event_images').insert(
            urls.map((url, i) => ({ event_id: eventId, url, sort_order: startOrder + i }))
        );
        if (error) throw error;
        if (existing.length === 0) {
            await dataService.updateEvent(eventId, { imageUrl: urls[0] });
        }
    },

    async removeEventImage(imageId: string): Promise<void> {
        const { data: image, error: fetchError } = await supabase
            .from('event_images')
            .select('event_id')
            .eq('id', imageId)
            .single();
        if (fetchError) throw fetchError;
        const { error } = await supabase.from('event_images').delete().eq('id', imageId);
        if (error) throw error;

        const remaining = await dataService.getEventImages(image.event_id);
        await dataService.updateEvent(image.event_id, { imageUrl: remaining[0]?.url ?? null });
    },

    async reorderEventImages(eventId: string, orderedImageIds: string[]): Promise<void> {
        await Promise.all(
            orderedImageIds.map((id, i) => supabase.from('event_images').update({ sort_order: i }).eq('id', id))
        );
        const images = await dataService.getEventImages(eventId);
        await dataService.updateEvent(eventId, { imageUrl: images[0]?.url ?? null });
    },

    // Users (profiles) — readable by the profile owner or a superadmin (RLS-enforced)
    async getUsers(): Promise<AuthUser[]> {
        const { data, error } = await supabase
            .from('profiles')
            .select('id, name, email, role, mfa_exempt, organization_members(organization_id, organizations(id, name))');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            name: row.name,
            email: row.email,
            role: row.role as UserRole,
            avatar: row.name?.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2),
            organizations: (row.organization_members ?? [])
                .map((m: any) => m.organizations)
                .filter(Boolean)
                .map((o: any) => ({ id: o.id, name: o.name })),
            mfaExempt: row.mfa_exempt ?? false,
        }));
    },

    // Global Stats for Super Admin
    async getGlobalStats() {
        const [events, orgs] = await Promise.all([dataService.getEvents(), dataService.getOrganizations()]);

        let totalSold = 0;
        let totalCapacity = 0;
        let totalRevenue = 0;
        let totalProfit = 0;

        for (const event of events) {
            const org = orgs.find((o) => o.id === event.organizationId);
            const fee = org ? org.feePercentage : 10;
            for (const type of event.ticketTypes) {
                totalSold += type.sold;
                totalCapacity += type.capacity;
                const revenue = type.sold * type.price;
                totalRevenue += revenue;
                totalProfit += (revenue * fee) / 100;
            }
        }

        return {
            totalSold,
            totalCapacity,
            totalRevenue,
            totalProfit,
            orgCount: orgs.length,
            eventCount: events.length,
        };
    },

    // Real per-organization -> per-event finance breakdown (superadmin
    // Finanzas page). Revenue is computed from actual non-cancelled tickets
    // (same model EventDetail.tsx uses), split by the order's sales_channel
    // so a taquilla-specific fee (org.taquillaFeePercentage) can apply
    // separately from the digital fee.
    async getFinanceSummaryByOrganization(): Promise<{
        organization: Organization;
        events: { event: EventRecord; revenueOnline: number; revenueTaquilla: number; revenuePreventa: number; profit: number }[];
        totalRevenue: number;
        totalProfit: number;
    }[]> {
        const [orgs, events, ticketsRes] = await Promise.all([
            dataService.getOrganizations(),
            dataService.getEvents(),
            supabase.from('tickets').select('event_id, status, event_ticket_types(price), orders(organization_id, sales_channel, is_preventa)'),
        ]);
        if (ticketsRes.error) throw ticketsRes.error;

        const perEvent: Record<string, { online: number; taquilla: number; preventa: number }> = {};
        for (const row of (ticketsRes.data ?? []) as any[]) {
            if (row.status === 'cancelled') continue;
            const price = Number(row.event_ticket_types?.price ?? 0);
            const bucket = perEvent[row.event_id] ?? (perEvent[row.event_id] = { online: 0, taquilla: 0, preventa: 0 });
            // Igual que en getOrganizationSalesDetail: una venta de
            // preventa nunca suma también a online/taquilla, para no
            // aplicar el fee normal Y el de preventa sobre el mismo dinero.
            if (row.orders?.is_preventa) {
                bucket.preventa += price;
            } else {
                const channel: 'online' | 'taquilla' = row.orders?.sales_channel === 'taquilla' ? 'taquilla' : 'online';
                bucket[channel] += price;
            }
        }

        return orgs.map((organization) => {
            const orgEvents = events.filter((e) => e.organizationId === organization.id);
            const taquillaFeePct = organization.taquillaFeePercentage ?? organization.feePercentage;
            const preventaFeePct = organization.preventaFeePercentage ?? organization.feePercentage;
            const eventSummaries = orgEvents.map((event) => {
                const bucket = perEvent[event.id] ?? { online: 0, taquilla: 0, preventa: 0 };
                const profit = (bucket.online * organization.feePercentage) / 100
                    + (bucket.taquilla * taquillaFeePct) / 100
                    + (bucket.preventa * preventaFeePct) / 100;
                return { event, revenueOnline: bucket.online, revenueTaquilla: bucket.taquilla, revenuePreventa: bucket.preventa, profit };
            });
            const totalRevenue = eventSummaries.reduce((s, e) => s + e.revenueOnline + e.revenueTaquilla + e.revenuePreventa, 0);
            const totalProfit = eventSummaries.reduce((s, e) => s + e.profit, 0);
            return { organization, events: eventSummaries, totalRevenue, totalProfit };
        });
    },

    // Real monthly gross revenue for the last N months (superadmin dashboard
    // chart), computed from actual paid/refunded orders instead of a
    // hand-typed placeholder series. Zero-fills months with no orders.
    async getMonthlyRevenueSeries(months: number = 6): Promise<{ month: string; revenue: number }[]> {
        const { data, error } = await supabase
            .from('orders')
            .select('paid_at, subtotal')
            .in('status', ['paid', 'refunded'])
            .not('paid_at', 'is', null);
        if (error) throw error;

        const now = new Date();
        const buckets: { key: string; label: string; revenue: number }[] = [];
        for (let i = months - 1; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            buckets.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString('es-MX', { month: 'short' }), revenue: 0 });
        }
        const byKey = new Map(buckets.map((b) => [b.key, b]));
        for (const row of (data ?? []) as any[]) {
            const d = new Date(row.paid_at);
            const bucket = byKey.get(`${d.getFullYear()}-${d.getMonth()}`);
            if (bucket) bucket.revenue += Number(row.subtotal ?? 0);
        }
        return buckets.map((b) => ({ month: b.label, revenue: b.revenue }));
    },

    // Single source of truth for "how many tickets / how much revenue, over
    // what time" on the organization dashboard — replaces the two previously
    // disconnected sources (event_ticket_types.sold for the count,
    // getFinanceSummaryByOrganization for the revenue) with one query that
    // can also be scoped to one event and/or a date range. Anchored on
    // `orders` (not `tickets`) so every filter is a plain top-level column
    // filter, matching every other query in this file — the nested
    // tickets(...) embed is fetched unfiltered and reduced in JS excluding
    // cancelled tickets, exactly like getFinanceSummaryByOrganization already
    // does, so a partial refund is reflected correctly even though
    // orders.subtotal is never decremented by refund_tickets().
    async getOrganizationSalesDetail(
        organizationId: string,
        filters?: { eventId?: string; dateFrom?: string; dateTo?: string }
    ): Promise<OrganizationSalesDetail> {
        let query = supabase
            .from('orders')
            .select('paid_at, event_id, sales_channel, sold_by, is_preventa, profiles!sold_by(role), tickets(status, event_ticket_types(price))')
            .eq('organization_id', organizationId)
            .in('status', ['paid', 'refunded'])
            .not('paid_at', 'is', null);

        if (filters?.eventId) query = query.eq('event_id', filters.eventId);
        if (filters?.dateFrom) {
            query = query.gte('paid_at', filters.dateFrom.includes('T')
                ? new Date(filters.dateFrom).toISOString() // instante exacto elegido en "Desde"
                : localDayBoundaryIso(filters.dateFrom));
        }
        if (filters?.dateTo) {
            query = filters.dateTo.includes('T')
                ? query.lte('paid_at', new Date(filters.dateTo).toISOString()) // instante exacto elegido en "Hasta"
                : query.lt('paid_at', localDayBoundaryIso(filters.dateTo, 1)); // exclusivo: antes del día siguiente
        }

        const { data, error } = await query;
        if (error) throw error;
        const rows = (data ?? []) as any[];

        const now = new Date();
        let end: Date;
        if (filters?.dateTo) {
            end = parseFilterBoundary(filters.dateTo);
        } else {
            end = now;
        }
        let start: Date;
        if (filters?.dateFrom) {
            start = parseFilterBoundary(filters.dateFrom);
        } else if (rows.length > 0) {
            start = new Date(Math.min(...rows.map((r) => new Date(r.paid_at).getTime())));
        } else {
            start = end; // organización/evento sin ventas todavía — un bucket vacío, sin tronar
        }

        const spanDays = Math.max(0, (end.getTime() - start.getTime()) / 86400000);
        const granularity: SalesGranularity = spanDays <= 31 ? 'day' : spanDays <= 180 ? 'week' : 'month';

        const buckets: SalesBucket[] = [];
        if (granularity === 'day') {
            let cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
            const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
            while (cur <= last) {
                buckets.push({ key: dayKey(cur), bucketLabel: dayLabel(cur), bucketStart: cur.toISOString(), ticketsSold: 0, revenue: 0, breakdown: { online: 0, taquillaDirecto: 0, promotor: 0, preventa: 0, cortesia: 0 } });
                cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
            }
        } else if (granularity === 'week') {
            let cur = mondayOf(start);
            const last = mondayOf(end);
            while (cur <= last) {
                buckets.push({ key: dayKey(cur), bucketLabel: weekLabel(cur), bucketStart: cur.toISOString(), ticketsSold: 0, revenue: 0, breakdown: { online: 0, taquillaDirecto: 0, promotor: 0, preventa: 0, cortesia: 0 } });
                cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 7);
            }
        } else {
            let cur = new Date(start.getFullYear(), start.getMonth(), 1);
            const last = new Date(end.getFullYear(), end.getMonth(), 1);
            while (cur <= last) {
                buckets.push({ key: monthKey(cur), bucketLabel: monthLabel(cur), bucketStart: cur.toISOString(), ticketsSold: 0, revenue: 0, breakdown: { online: 0, taquillaDirecto: 0, promotor: 0, preventa: 0, cortesia: 0 } });
                cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
            }
        }
        const byKey = new Map(buckets.map((b) => [b.key, b]));

        let totalTicketsSold = 0, totalRevenue = 0, revenueOnline = 0, revenueTaquilla = 0, revenuePreventa = 0;
        const breakdown: OrganizationSalesDetail['breakdown'] = {
            online: { count: 0, revenue: 0 },
            taquillaDirecto: { count: 0, revenue: 0 },
            promotor: { count: 0, revenue: 0 },
            preventa: { count: 0, revenue: 0, online: 0, taquilla: 0 },
            cortesia: { count: 0 },
        };
        const promoterRevenueById: Record<string, number> = {};
        for (const order of rows) {
            const paidAt = new Date(order.paid_at);
            const key = granularity === 'day' ? dayKey(paidAt) : granularity === 'week' ? dayKey(mondayOf(paidAt)) : monthKey(paidAt);
            const bucket = byKey.get(key);
            // role del vendedor solo existe si sold_by no es null Y RLS
            // permitió leer ese profile (migración 0039). Si el vendedor ya
            // no es miembro de ninguna org que el caller administre, el
            // embed vuelve null a propósito — la venta sigue contando, solo
            // cae en taquillaDirecto por el fallback de abajo.
            const sellerRole = (order as any).profiles?.role ?? null;
            const isPreventa = (order as any).is_preventa === true;
            for (const ticket of order.tickets ?? []) {
                if (ticket.status === 'cancelled') continue;
                const price = Number(ticket.event_ticket_types?.price ?? 0);
                totalTicketsSold += 1;
                totalRevenue += price;
                if (bucket) { bucket.ticketsSold += 1; bucket.revenue += price; }

                // Fee de plataforma: 3 baldes mutuamente excluyentes por
                // revenue (online/taquilla "normal" vs. preventa) — una
                // venta preventa NUNCA suma también a revenueOnline/
                // revenueTaquilla, para que totalProfit no aplique el fee
                // normal Y el de preventa sobre el mismo dinero.
                if (price > 0 && isPreventa) {
                    revenuePreventa += price;
                } else if (order.sales_channel === 'taquilla') {
                    revenueTaquilla += price;
                } else {
                    revenueOnline += price;
                }

                // Desglose de pantalla: online/taquillaDirecto/promotor/
                // cortesia son mutuamente excluyentes, SIN cambios respecto
                // a antes de preventa (así un promotor que vende durante la
                // ventana de preventa se sigue contando en breakdown.promotor
                // y en promoterRevenueById — su comisión no depende de si
                // hubo preventa).
                if (price === 0) {
                    breakdown.cortesia.count += 1;
                    if (bucket) bucket.breakdown.cortesia += 1;
                } else if (order.sales_channel === 'online') {
                    breakdown.online.count += 1;
                    breakdown.online.revenue += price;
                    if (bucket) bucket.breakdown.online += 1;
                } else if (sellerRole === 'promotor') {
                    breakdown.promotor.count += 1;
                    breakdown.promotor.revenue += price;
                    if (bucket) bucket.breakdown.promotor += 1;
                    const sellerId = (order as any).sold_by as string;
                    promoterRevenueById[sellerId] = (promoterRevenueById[sellerId] ?? 0) + price;
                } else {
                    breakdown.taquillaDirecto.count += 1;
                    breakdown.taquillaDirecto.revenue += price;
                    if (bucket) bucket.breakdown.taquillaDirecto += 1;
                }

                // Capa informativa de preventa: se suma APARTE, sin quitar
                // nada de los conteos de arriba (un boleto de preventa
                // vendido en línea ya cuenta en breakdown.online — esto solo
                // permite saber cuánto de eso fue preventa).
                if (price > 0 && isPreventa) {
                    breakdown.preventa.count += 1;
                    breakdown.preventa.revenue += price;
                    if (order.sales_channel === 'taquilla') breakdown.preventa.taquilla += 1; else breakdown.preventa.online += 1;
                    if (bucket) bucket.breakdown.preventa += 1;
                }
            }
        }

        const peakBucket = buckets.reduce<SalesBucket | null>(
            (max, b) => (b.ticketsSold > 0 && (!max || b.ticketsSold > max.ticketsSold) ? b : max), null
        );

        return {
            series: buckets.map((b) => ({ bucketLabel: b.bucketLabel, bucketStart: b.bucketStart, ticketsSold: b.ticketsSold, revenue: b.revenue, breakdown: b.breakdown })),
            totalTicketsSold, totalRevenue, revenueOnline, revenueTaquilla, revenuePreventa, breakdown, promoterRevenueById,
            peak: peakBucket ? { bucketLabel: peakBucket.bucketLabel, ticketsSold: peakBucket.ticketsSold } : null,
        };
    },

    // Seat map
    async getSeatMap(eventId: string): Promise<SeatRecord[]> {
        const { data, error } = await supabase
            .from('event_seats')
            .select('*')
            .eq('event_id', eventId)
            .order('row_index')
            .order('col_index');
        if (error) throw error;
        return (data ?? []).map(mapSeat);
    },

    async saveSeatMap(
        eventId: string,
        seats: { rowIndex: number; colIndex: number; rowLabel: string; seatNumber: string; ticketTypeId: string; section?: string }[]
    ): Promise<void> {
        const existing = await dataService.getSeatMap(eventId);
        const key = (rowIndex: number, colIndex: number) => `${rowIndex}-${colIndex}`;
        const existingByPos = new Map(existing.map((s) => [key(s.rowIndex, s.colIndex), s]));
        const newPositions = new Set(seats.map((s) => key(s.rowIndex, s.colIndex)));

        const toDelete = existing.filter((s) => !newPositions.has(key(s.rowIndex, s.colIndex))).map((s) => s.id);
        if (toDelete.length) {
            const { error } = await supabase.from('event_seats').delete().in('id', toDelete);
            if (error) throw error;
        }

        const toInsert = seats.filter((s) => !existingByPos.has(key(s.rowIndex, s.colIndex)));
        if (toInsert.length) {
            const { error } = await supabase.from('event_seats').insert(
                toInsert.map((s) => ({
                    event_id: eventId,
                    ticket_type_id: s.ticketTypeId,
                    section: s.section ?? null,
                    row_label: s.rowLabel,
                    seat_number: s.seatNumber,
                    row_index: s.rowIndex,
                    col_index: s.colIndex,
                }))
            );
            if (error) throw error;
        }

        for (const s of seats) {
            const prior = existingByPos.get(key(s.rowIndex, s.colIndex));
            if (prior && prior.ticketTypeId !== s.ticketTypeId) {
                const { error } = await supabase
                    .from('event_seats')
                    .update({ ticket_type_id: s.ticketTypeId, section: s.section ?? null })
                    .eq('id', prior.id);
                if (error) throw error;
            }
        }
    },

    async holdSeats(eventId: string, seatIds: string[]): Promise<{ seatId: string; holdExpiresAt: string }[]> {
        const { data, error } = await supabase.rpc('hold_event_seats', { p_event_id: eventId, p_seat_ids: seatIds });
        if (error) throw error;
        return (data ?? []).map((r: any) => ({ seatId: r.seat_id, holdExpiresAt: r.hold_expires_at }));
    },

    async releaseSeats(seatIds: string[]): Promise<void> {
        const { error } = await supabase.rpc('release_event_seats', { p_seat_ids: seatIds });
        if (error) throw error;
    },

    // Purchase — covers online self-checkout, $0 courtesy tickets, and
    // taquilla walk-in sales; the RPC's own authorization decides what a
    // given caller/userId combination is allowed to do.
    async createOrder(input: {
        eventId: string;
        organizationId: string;
        userId: string | null;
        customerName: string;
        customerEmail: string;
        customerPhone: string;
        paymentReference: string;
        items?: { ticketTypeId: string; quantity: number }[];
        seatIds?: string[];
        salesChannel?: 'online' | 'taquilla';
        idempotencyKey?: string;
    }): Promise<string> {
        const { data, error } = await supabase.rpc('create_order_and_tickets', {
            p_event_id: input.eventId,
            p_organization_id: input.organizationId,
            p_user_id: input.userId,
            p_customer_name: input.customerName,
            p_customer_email: input.customerEmail,
            p_customer_phone: input.customerPhone,
            p_payment_reference: input.paymentReference,
            p_items: input.items ? input.items.map((i) => ({ ticket_type_id: i.ticketTypeId, quantity: i.quantity })) : null,
            p_seat_ids: input.seatIds ?? null,
            p_sales_channel: input.salesChannel ?? 'online',
            p_idempotency_key: input.idempotencyKey ?? null,
        });
        if (error) throw error;
        return data as string;
    },

    // organizations is RLS-restricted to members/superadmin, so a guest
    // buyer can't read reservation_hold_minutes directly — this narrow RPC
    // exposes just that one number for checkout's "reserved for X" message.
    async getEventHoldMinutes(eventId: string): Promise<number> {
        const { data, error } = await supabase.rpc('get_event_hold_minutes', { p_event_id: eventId });
        if (error) throw error;
        return (data as number | null) ?? 4320;
    },

    // Real-money online purchases go through this instead of createOrder:
    // reserves inventory/seats and creates a 'pending' order, but issues no
    // tickets yet — those only get minted by confirm_order_paid, once the
    // OrkestaPay webhook confirms payment. See createOrkestaCheckout below.
    async reserveOrder(input: {
        eventId: string;
        organizationId: string;
        userId: string;
        customerName: string;
        customerEmail: string;
        customerPhone: string;
        items?: { ticketTypeId: string; quantity: number }[];
        seatIds?: string[];
        idempotencyKey?: string;
    }): Promise<string> {
        const { data, error } = await supabase.rpc('reserve_order', {
            p_event_id: input.eventId,
            p_organization_id: input.organizationId,
            p_user_id: input.userId,
            p_customer_name: input.customerName,
            p_customer_email: input.customerEmail,
            p_customer_phone: input.customerPhone,
            p_items: input.items ? input.items.map((i) => ({ ticket_type_id: i.ticketTypeId, quantity: i.quantity })) : null,
            p_seat_ids: input.seatIds ?? null,
            p_idempotency_key: input.idempotencyKey ?? null,
        });
        if (error) throw error;
        return data as string;
    },

    // Builds an OrkestaPay hosted Checkout for an already-reserved order and
    // returns the URL to send the buyer's browser to.
    async createOrkestaCheckout(orderId: string): Promise<string> {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('Not authenticated');
        const res = await fetch('/api/payments/orkesta/create-checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ orderId }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'No se pudo iniciar el pago');
        return json.checkoutRedirectUrl;
    },

    // Releases a still-'pending' reservation (buyer canceled on OrkestaPay's
    // hosted page) — frees inventory/seats immediately instead of waiting
    // for the organization's configured reservation window to lazily
    // reclaim it on someone else's next visit.
    async releaseOrder(orderId: string): Promise<void> {
        const { error } = await supabase.rpc('release_order', { p_order_id: orderId });
        if (error) throw error;
    },

    // Orders/tickets for an event (organizer/superadmin view — RLS-scoped)
    async getTicketsForEvent(eventId: string): Promise<TicketRecord[]> {
        const { data, error } = await supabase
            .from('tickets')
            .select(
                'id, order_id, ticket_type_id, status, refunded_at, created_at, event_ticket_types(name, price), event_seats(row_label, seat_number), orders(customer_name, customer_email, total)'
            )
            .eq('event_id', eventId)
            .order('created_at', { ascending: false });
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            orderId: row.order_id,
            ticketTypeId: row.ticket_type_id,
            ticketTypeName: row.event_ticket_types?.name ?? '',
            unitPrice: Number(row.event_ticket_types?.price ?? 0),
            status: row.status,
            seatLabel: row.event_seats ? `${row.event_seats.row_label}-${row.event_seats.seat_number}` : null,
            refundedAt: row.refunded_at,
            customerName: row.orders?.customer_name ?? '',
            customerEmail: row.orders?.customer_email ?? '',
            orderTotal: Number(row.orders?.total ?? 0),
            createdAt: row.created_at,
        }));
    },

    // The logged-in buyer's own tickets, across every organization they've
    // bought from (User Wallet). No client-side filter needed — RLS already
    // restricts tickets to owner_profile_id = auth.uid() for a 'user' role.
    async getTicketsForOwner(): Promise<MyTicketRecord[]> {
        const { data, error } = await supabase
            .from('tickets')
            .select(
                'id, order_id, status, qr_code, created_at, event_ticket_types(name, price), event_seats(row_label, seat_number), events(id, name, event_date, category, image_url, venues(name))'
            )
            .order('created_at', { ascending: false });
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            orderId: row.order_id,
            status: row.status,
            qrCode: row.qr_code,
            ticketTypeName: row.event_ticket_types?.name ?? '',
            unitPrice: Number(row.event_ticket_types?.price ?? 0),
            seatLabel: row.event_seats ? `${row.event_seats.row_label}-${row.event_seats.seat_number}` : null,
            eventId: row.events?.id ?? '',
            eventName: row.events?.name ?? '',
            eventDate: row.events?.event_date ?? '',
            eventCategory: row.events?.category ?? null,
            eventImageUrl: row.events?.image_url ?? null,
            venueName: row.events?.venues?.name ?? '',
            createdAt: row.created_at,
        }));
    },

    // Courtesy ($0 ticket) and refund counts across many events in one
    // query, for org/superadmin dashboards that list several events at once
    // (avoids an N+1 per-event round trip).
    async getEventStatsSummary(eventIds: string[]): Promise<Record<string, { courtesyCount: number; refundedCount: number }>> {
        const result: Record<string, { courtesyCount: number; refundedCount: number }> = {};
        for (const id of eventIds) result[id] = { courtesyCount: 0, refundedCount: 0 };
        if (eventIds.length === 0) return result;

        const { data, error } = await supabase
            .from('tickets')
            .select('event_id, status, event_ticket_types(price)')
            .in('event_id', eventIds);
        if (error) throw error;

        for (const row of (data ?? []) as any[]) {
            const bucket = result[row.event_id] ?? (result[row.event_id] = { courtesyCount: 0, refundedCount: 0 });
            if (Number(row.event_ticket_types?.price ?? 0) === 0) bucket.courtesyCount++;
            if (row.status === 'cancelled') bucket.refundedCount++;
        }
        return result;
    },

    // Cancels the tickets in the database first (refund_tickets, unchanged),
    // then — for any order that went through OrkestaPay — refunds the
    // proportional amount at the gateway. Routed through a serverless
    // endpoint (rather than calling refund_tickets directly) purely to
    // sequence in the real gateway call; the RPC still does 100% of the
    // authorization/DB-rollback work, unmodified.
    async refundTickets(ticketIds: string[]): Promise<void> {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('Not authenticated');
        const res = await fetch('/api/payments/orkesta/refund', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ ticketIds }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'No se pudo procesar el reembolso');
    },

    // Gate scanning / check-in (Fase 1 del roadmap de blindaje)
    async checkInTicket(qrCode: string, eventId: string, deviceId?: string): Promise<CheckInResult> {
        const { data, error } = await supabase.rpc('check_in_ticket', {
            p_qr_code: qrCode,
            p_event_id: eventId,
            p_device_id: deviceId ?? null,
        });
        if (error) throw error;
        const row = Array.isArray(data) ? data[0] : data;
        return {
            result: row.result,
            ticketId: row.ticket_id,
            ticketTypeName: row.ticket_type_name,
            seatLabel: row.seat_label,
            holderName: row.holder_name,
            checkedInAt: row.checked_in_at,
            checkedInByName: row.checked_in_by_name,
        };
    },

    async undoCheckIn(ticketId: string): Promise<void> {
        const { error } = await supabase.rpc('undo_check_in', { p_ticket_id: ticketId });
        if (error) throw error;
    },

    async getScansForEvent(eventId: string): Promise<GateScanRecord[]> {
        const { data, error } = await supabase
            .from('ticket_scans')
            .select('id, ticket_id, result, scanned_at, device_id, profiles(name)')
            .eq('event_id', eventId)
            .order('scanned_at', { ascending: false })
            .limit(50);
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            ticketId: row.ticket_id,
            result: row.result,
            scannedAt: row.scanned_at,
            deviceId: row.device_id,
            scannedByName: row.profiles?.name ?? '',
        }));
    },

    async getTicketDisplaySeed(ticketId: string): Promise<string> {
        const { data, error } = await supabase.rpc('get_ticket_display_seed', { p_ticket_id: ticketId });
        if (error) throw error;
        return data as string;
    },

    // Fase 2 del roadmap de blindaje (escaneo offline).
    async getEventSigningKey(eventId: string): Promise<string> {
        const { data, error } = await supabase.rpc('get_event_signing_key', { p_event_id: eventId });
        if (error) throw error;
        return data as string;
    },

    async getEventGateManifest(eventId: string): Promise<GateManifestEntry[]> {
        const { data, error } = await supabase.rpc('get_event_gate_manifest', { p_event_id: eventId });
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            ticketId: row.ticket_id,
            eventId,
            status: row.status,
            ticketTypeName: row.ticket_type_name,
            seatLabel: row.seat_label,
            holderName: row.holder_name,
            allowStaticQr: row.allow_static_qr,
            qrHash: row.qr_hash,
        }));
    },

    async syncTicketScans(eventId: string, scans: {
        clientScanId: string; qrCode: string; deviceId: string; scannedAt: string;
    }[]): Promise<{ clientScanId: string; ticketId: string | null; serverResult: CheckInOutcome; conflict: boolean }[]> {
        // The server re-verifies each qrCode's signature against the real
        // event key at sync time — it never trusts the device's own local
        // (offline) resolution of which ticket a code belonged to.
        const { data, error } = await supabase.rpc('sync_ticket_scans', {
            p_event_id: eventId,
            p_scans: scans.map((s) => ({ clientScanId: s.clientScanId, qrCode: s.qrCode, deviceId: s.deviceId, scannedAt: s.scannedAt })),
        });
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            clientScanId: row.client_scan_id,
            ticketId: row.ticket_id,
            serverResult: row.server_result,
            conflict: row.conflict,
        }));
    },

    // Box-office (taquilla) staff account creation — goes through a
    // serverless function since creating a real auth user needs the
    // service-role key, which must never reach the browser.
    async inviteStaff(
        name: string,
        email: string,
        role: 'organization' | 'taquilla' | 'validador' | 'broker' | 'promotor',
        organizationIds: string[]
    ): Promise<{ email: string; temporaryPassword: string }> {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('Not authenticated');
        const res = await fetch('/api/organization/invite-staff', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({ name, email, role, organizationIds }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to invite staff');
        return json;
    },

    // Builds/updates the ticket's Google Wallet pass server-side (its
    // barcode is always the ticket's current qr_code) and returns a
    // "Save to Google Wallet" link.
    async getGoogleWalletSaveUrl(ticketId: string): Promise<string> {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('Not authenticated');
        const res = await fetch(`/api/wallet/google/${ticketId}`, {
            headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to build Google Wallet pass');
        return json.saveUrl;
    },

    // Organization membership management (superadmin-only per RLS)
    async getOrganizationMembers(organizationId: string): Promise<AuthUser[]> {
        const { data, error } = await supabase
            .from('organization_members')
            .select('profiles(id, name, email, role, mfa_exempt)')
            .eq('organization_id', organizationId);
        if (error) throw error;
        return (data ?? [])
            .map((row: any) => row.profiles)
            .filter(Boolean)
            .map((p: any) => ({
                id: p.id,
                name: p.name,
                email: p.email,
                role: p.role as UserRole,
                avatar: p.name?.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2),
                organizations: [],
                mfaExempt: p.mfa_exempt ?? false,
            }));
    },

    async addExistingUserToOrganization(profileId: string, organizationId: string): Promise<void> {
        const { error } = await supabase.from('organization_members').insert({ profile_id: profileId, organization_id: organizationId });
        if (error) throw error;
    },

    async removeUserFromOrganization(profileId: string, organizationId: string): Promise<void> {
        const { error } = await supabase
            .from('organization_members')
            .delete()
            .eq('profile_id', profileId)
            .eq('organization_id', organizationId);
        if (error) throw error;
    },

    // Broker contracts (superadmin-only per RLS) — the commercial agreement
    // between the platform and a broker for one organization: what % they
    // earn, and whether that % is computed from the event's ticket revenue
    // or from the platform's own fee. A broker can have at most one
    // contract per organization (editing replaces it, doesn't stack).
    // Superadmin-only: every broker contract across every broker, for the
    // "Brokers" admin page (RLS returns all rows for is_superadmin(), not
    // just the caller's own).
    async getAllBrokerContracts(): Promise<BrokerContract[]> {
        const { data, error } = await supabase
            .from('broker_contracts')
            .select('id, broker_profile_id, organization_id, commission_basis, commission_percentage, notes, created_at, organizations(name)')
            .order('created_at');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            brokerProfileId: row.broker_profile_id,
            organizationId: row.organization_id,
            organizationName: row.organizations?.name ?? '',
            commissionBasis: row.commission_basis,
            commissionPercentage: Number(row.commission_percentage),
            notes: row.notes,
            createdAt: row.created_at,
        }));
    },

    async getBrokerContracts(brokerProfileId: string): Promise<BrokerContract[]> {
        const { data, error } = await supabase
            .from('broker_contracts')
            .select('id, broker_profile_id, organization_id, commission_basis, commission_percentage, notes, created_at, organizations(name)')
            .eq('broker_profile_id', brokerProfileId)
            .order('created_at');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            brokerProfileId: row.broker_profile_id,
            organizationId: row.organization_id,
            organizationName: row.organizations?.name ?? '',
            commissionBasis: row.commission_basis,
            commissionPercentage: Number(row.commission_percentage),
            notes: row.notes,
            createdAt: row.created_at,
        }));
    },

    async createBrokerContract(input: {
        brokerProfileId: string;
        organizationId: string;
        commissionBasis: 'ticket_revenue' | 'platform_fee';
        commissionPercentage: number;
        notes?: string | null;
    }): Promise<void> {
        const { error } = await supabase.from('broker_contracts').insert({
            broker_profile_id: input.brokerProfileId,
            organization_id: input.organizationId,
            commission_basis: input.commissionBasis,
            commission_percentage: input.commissionPercentage,
            notes: input.notes ?? null,
        });
        if (error) throw error;
    },

    async updateBrokerContract(id: string, input: {
        commissionBasis: 'ticket_revenue' | 'platform_fee';
        commissionPercentage: number;
        notes?: string | null;
    }): Promise<void> {
        const { error } = await supabase.from('broker_contracts').update({
            commission_basis: input.commissionBasis,
            commission_percentage: input.commissionPercentage,
            notes: input.notes ?? null,
        }).eq('id', id);
        if (error) throw error;
    },

    async deleteBrokerContract(id: string): Promise<void> {
        const { error } = await supabase.from('broker_contracts').delete().eq('id', id);
        if (error) throw error;
    },

    // The broker's own view — computed server-side (get_broker_transactions),
    // never exposes the event's real revenue, only the broker's own
    // already-calculated commission per paid order.
    async getBrokerTransactions(): Promise<BrokerTransaction[]> {
        const { data, error } = await supabase.rpc('get_broker_transactions');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            orderId: row.order_id,
            organizationId: row.organization_id,
            organizationName: row.organization_name,
            eventId: row.event_id,
            eventName: row.event_name,
            eventDate: row.event_date,
            paidAt: row.paid_at,
            salesChannel: row.sales_channel,
            commissionBasis: row.commission_basis,
            commissionPercentage: Number(row.commission_percentage),
            commissionAmount: Number(row.commission_amount),
        }));
    },

    // Promoter terms (superadmin-only per RLS) — the commercial agreement
    // between the platform and a promoter for one organization: the
    // commission % they earn on top of their goal tracking. A promoter can
    // have at most one terms record per organization (editing replaces it,
    // doesn't stack).
    // Superadmin-only: every promoter terms record across every promoter,
    // for the "Promotores" admin page (RLS returns all rows for
    // is_superadmin(), not just the caller's own).
    async getAllPromoterTerms(): Promise<PromoterTerms[]> {
        const { data, error } = await supabase
            .from('promoter_terms')
            .select('id, promoter_profile_id, organization_id, commission_percentage, notes, created_at, organizations(name)')
            .order('created_at');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            promoterProfileId: row.promoter_profile_id,
            organizationId: row.organization_id,
            organizationName: row.organizations?.name ?? '',
            commissionPercentage: Number(row.commission_percentage),
            notes: row.notes,
            createdAt: row.created_at,
        }));
    },

    async getPromoterTermsForOrganization(organizationId: string): Promise<PromoterTerms[]> {
        const { data, error } = await supabase
            .from('promoter_terms')
            .select('id, promoter_profile_id, organization_id, commission_percentage, notes, created_at, organizations(name)')
            .eq('organization_id', organizationId)
            .order('created_at');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            promoterProfileId: row.promoter_profile_id,
            organizationId: row.organization_id,
            organizationName: row.organizations?.name ?? '',
            commissionPercentage: Number(row.commission_percentage),
            notes: row.notes,
            createdAt: row.created_at,
        }));
    },

    async createPromoterTerms(input: {
        promoterProfileId: string;
        organizationId: string;
        commissionPercentage: number;
        notes?: string | null;
    }): Promise<void> {
        const { error } = await supabase.from('promoter_terms').insert({
            promoter_profile_id: input.promoterProfileId,
            organization_id: input.organizationId,
            commission_percentage: input.commissionPercentage,
            notes: input.notes ?? null,
        });
        if (error) throw error;
    },

    async updatePromoterTerms(id: string, input: {
        commissionPercentage: number;
        notes?: string | null;
    }): Promise<void> {
        const { error } = await supabase.from('promoter_terms').update({
            commission_percentage: input.commissionPercentage,
            notes: input.notes ?? null,
        }).eq('id', id);
        if (error) throw error;
    },

    async deletePromoterTerms(id: string): Promise<void> {
        const { error } = await supabase.from('promoter_terms').delete().eq('id', id);
        if (error) throw error;
    },

    // Promoter goals — the ticket-count target a promoter commits to for a
    // given date period, within one organization.
    async getPromoterGoals(promoterProfileId: string, organizationId: string): Promise<PromoterGoal[]> {
        const { data, error } = await supabase
            .from('promoter_goals')
            .select('id, promoter_profile_id, organization_id, period_start, period_end, target_ticket_count, notes, created_at')
            .eq('promoter_profile_id', promoterProfileId)
            .eq('organization_id', organizationId)
            .order('period_start', { ascending: false });
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            promoterProfileId: row.promoter_profile_id,
            organizationId: row.organization_id,
            periodStart: row.period_start,
            periodEnd: row.period_end,
            targetTicketCount: row.target_ticket_count,
            notes: row.notes,
            createdAt: row.created_at,
        }));
    },

    async createPromoterGoal(input: {
        promoterProfileId: string;
        organizationId: string;
        periodStart: string;
        periodEnd: string;
        targetTicketCount: number;
        notes?: string | null;
    }): Promise<void> {
        const { error } = await supabase.from('promoter_goals').insert({
            promoter_profile_id: input.promoterProfileId,
            organization_id: input.organizationId,
            period_start: input.periodStart,
            period_end: input.periodEnd,
            target_ticket_count: input.targetTicketCount,
            notes: input.notes ?? null,
        });
        if (error) throw error;
    },

    async updatePromoterGoal(id: string, input: {
        periodStart: string;
        periodEnd: string;
        targetTicketCount: number;
        notes?: string | null;
    }): Promise<void> {
        const { error } = await supabase.from('promoter_goals').update({
            period_start: input.periodStart,
            period_end: input.periodEnd,
            target_ticket_count: input.targetTicketCount,
            notes: input.notes ?? null,
        }).eq('id', id);
        if (error) throw error;
    },

    async deletePromoterGoal(id: string): Promise<void> {
        const { error } = await supabase.from('promoter_goals').delete().eq('id', id);
        if (error) throw error;
    },

    // The promoter's own progress view — computed server-side
    // (get_promoter_progress), one row per goal period with tickets sold,
    // revenue, and the earned commission (if the promoter has terms set).
    async getPromoterProgress(): Promise<PromoterProgress[]> {
        const { data, error } = await supabase.rpc('get_promoter_progress');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            organizationId: row.organization_id,
            organizationName: row.organization_name,
            periodId: row.period_id,
            periodStart: row.period_start,
            periodEnd: row.period_end,
            targetTicketCount: row.target_ticket_count,
            ticketsSold: Number(row.tickets_sold),
            revenue: Number(row.revenue),
            commissionPercentage: row.commission_percentage != null ? Number(row.commission_percentage) : null,
            commissionEarned: row.commission_earned != null ? Number(row.commission_earned) : null,
        }));
    },

    async findProfileByEmail(email: string): Promise<{ id: string; name: string; email: string; role: UserRole } | null> {
        const { data, error } = await supabase.from('profiles').select('id, name, email, role').eq('email', email).maybeSingle();
        if (error || !data) return null;
        return data as any;
    },

    // Sales pipeline (leads/prospectos → conversión a organización)
    async getLeadPipelineStages(): Promise<LeadPipelineStage[]> {
        const { data, error } = await supabase.from('lead_pipeline_stages').select('*').order('sort_order');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            name: row.name,
            stageType: row.stage_type,
            color: row.color,
            sortOrder: row.sort_order,
        }));
    },

    async createLeadPipelineStage(input: { name: string; stageType: LeadPipelineStage['stageType']; color?: string | null; sortOrder: number }): Promise<void> {
        const { error } = await supabase.from('lead_pipeline_stages').insert({
            name: input.name,
            stage_type: input.stageType,
            color: input.color ?? null,
            sort_order: input.sortOrder,
        });
        if (error) throw error;
    },

    async updateLeadPipelineStage(id: string, input: { name: string; stageType: LeadPipelineStage['stageType']; color?: string | null }): Promise<void> {
        const { error } = await supabase.from('lead_pipeline_stages').update({
            name: input.name,
            stage_type: input.stageType,
            color: input.color ?? null,
        }).eq('id', id);
        if (error) throw error;
    },

    async deleteLeadPipelineStage(id: string): Promise<void> {
        const { error } = await supabase.from('lead_pipeline_stages').delete().eq('id', id);
        if (error) throw error;
    },

    async reorderLeadPipelineStages(orderedIds: string[]): Promise<void> {
        await Promise.all(orderedIds.map((id, index) =>
            supabase.from('lead_pipeline_stages').update({ sort_order: index }).eq('id', id)
        ));
    },

    async getLeadFields(): Promise<LeadFieldDefinition[]> {
        const { data, error } = await supabase.from('lead_fields').select('*').order('sort_order');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            fieldKey: row.field_key,
            label: row.label,
            fieldType: row.field_type,
            options: row.options,
            mapsToOrgField: row.maps_to_org_field,
            required: row.required,
            showOnCard: row.show_on_card,
            sortOrder: row.sort_order,
        }));
    },

    async createLeadField(input: {
        fieldKey: string; label: string; fieldType: LeadFieldType; options?: string[] | null;
        mapsToOrgField?: LeadOrgFieldMapping | null; required: boolean; showOnCard: boolean; sortOrder: number;
    }): Promise<void> {
        const { error } = await supabase.from('lead_fields').insert({
            field_key: input.fieldKey,
            label: input.label,
            field_type: input.fieldType,
            options: input.options ?? null,
            maps_to_org_field: input.mapsToOrgField ?? null,
            required: input.required,
            show_on_card: input.showOnCard,
            sort_order: input.sortOrder,
        });
        if (error) throw error;
    },

    async updateLeadField(id: string, input: {
        label: string; fieldType: LeadFieldType; options?: string[] | null;
        mapsToOrgField?: LeadOrgFieldMapping | null; required: boolean; showOnCard: boolean;
    }): Promise<void> {
        const { error } = await supabase.from('lead_fields').update({
            label: input.label,
            field_type: input.fieldType,
            options: input.options ?? null,
            maps_to_org_field: input.mapsToOrgField ?? null,
            required: input.required,
            show_on_card: input.showOnCard,
        }).eq('id', id);
        if (error) throw error;
    },

    async deleteLeadField(id: string): Promise<void> {
        const { error } = await supabase.from('lead_fields').delete().eq('id', id);
        if (error) throw error;
    },

    // Para un broker, RLS acota esto a sus propios leads automáticamente
    // (policy "broker reads own leads") — no hace falta un método aparte.
    async getLeads(): Promise<Lead[]> {
        const { data, error } = await supabase.from('leads').select('*').order('created_at');
        if (error) throw error;
        return (data ?? []).map(mapLead);
    },

    async createLead(input: { stageId: string; customFields: Record<string, string>; brokerProfileId?: string | null }): Promise<Lead> {
        const { data, error } = await supabase.from('leads').insert({
            stage_id: input.stageId,
            custom_fields: input.customFields,
            broker_profile_id: input.brokerProfileId ?? null,
        }).select('*').single();
        if (error) throw error;
        return mapLead(data);
    },

    // Puede lanzar un error cuyo `message` incluye "LEAD_MISSING_ORG_NAME"
    // cuando se mueve el lead a una etapa "won" sin un campo mapeado a
    // "Nombre" con valor — la UI debe mostrar ese caso de forma legible en
    // vez de un error genérico (mismo patrón que TICKET_TYPES_PAYABLE_RATIO
    // en VenueDesigner.tsx).
    async updateLead(id: string, input: {
        stageId?: string; customFields?: Record<string, string>;
        brokerProfileId?: string | null; reviewStatus?: LeadReviewStatus; rejectionReason?: string | null;
    }): Promise<void> {
        const payload: Record<string, unknown> = {};
        if (input.stageId !== undefined) payload.stage_id = input.stageId;
        if (input.customFields !== undefined) payload.custom_fields = input.customFields;
        if (input.brokerProfileId !== undefined) payload.broker_profile_id = input.brokerProfileId;
        if (input.reviewStatus !== undefined) payload.review_status = input.reviewStatus;
        if (input.rejectionReason !== undefined) payload.rejection_reason = input.rejectionReason;
        const { error } = await supabase.from('leads').update(payload).eq('id', id);
        if (error) throw error;
    },

    async deleteLead(id: string): Promise<void> {
        const { error } = await supabase.from('leads').delete().eq('id', id);
        if (error) throw error;
    },

    // Historial de cambios de etapa (ver LeadStageHistoryEntry) — alimenta
    // los reportes semanal/mensual y el filtro por fecha de cierre.
    async getLeadStageHistory(): Promise<LeadStageHistoryEntry[]> {
        const { data, error } = await supabase.from('lead_stage_history').select('*').order('changed_at');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            leadId: row.lead_id,
            fromStageId: row.from_stage_id,
            toStageId: row.to_stage_id,
            changedAt: row.changed_at,
        }));
    },

    async getLeadNeeds(): Promise<LeadNeed[]> {
        const { data, error } = await supabase.from('lead_needs').select('*').order('created_at');
        if (error) throw error;
        return (data ?? []).map((row: any) => ({
            id: row.id,
            leadId: row.lead_id,
            description: row.description,
            status: row.status,
            createdBy: row.created_by,
            resolvedBy: row.resolved_by,
            resolvedAt: row.resolved_at,
            createdAt: row.created_at,
        }));
    },

    // El broker crea sus propias necesidades (RLS exige created_by =
    // auth.uid() sobre un lead suyo, columna que ya tiene ese default en la
    // BD); el super admin también puede.
    async createLeadNeed(leadId: string, description: string): Promise<void> {
        const { error } = await supabase.from('lead_needs').insert({
            lead_id: leadId,
            description,
        });
        if (error) throw error;
    },

    // Solo el super admin puede resolver (RLS: "superadmin manages lead needs").
    async resolveLeadNeed(id: string): Promise<void> {
        const { data: { user } } = await supabase.auth.getUser();
        const { error } = await supabase.from('lead_needs').update({
            status: 'resolved',
            resolved_by: user?.id ?? null,
            resolved_at: new Date().toISOString(),
        }).eq('id', id);
        if (error) throw error;
    },

    // Única vía de un broker para subir un prospecto propio: entra como
    // "pending_review" en la primera etapa abierta, sin poder falsificar
    // broker_profile_id ni autoaprobarse (ver submit_broker_lead en 0052).
    async submitBrokerLead(customFields: Record<string, string>): Promise<string> {
        const { data, error } = await supabase.rpc('submit_broker_lead', { p_custom_fields: customFields });
        if (error) throw error;
        return data as string;
    },
};
