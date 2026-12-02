import jsPDF from "jspdf";

const BLACK: [number, number, number] = [10, 10, 10];
const GOLD: [number, number, number] = [212, 175, 55];
const GREEN: [number, number, number] = [50, 128, 34];
const INK: [number, number, number] = [19, 18, 15];
const MUTED: [number, number, number] = [120, 116, 105];
const BORDER: [number, number, number] = [225, 219, 200];
// Mismos tokens --chart-3/--chart-4/--chart-neutral (light) que usa el
// dashboard para "Por promotor"/"Cortesías"/"Disponibles" — para que un
// canal sea el mismo color en pantalla y en el PDF.
const CHART_RED: [number, number, number] = [225, 29, 72];
const CHART_BLUE: [number, number, number] = [59, 110, 165];
// Mismo --chart-5 (violeta) que el dashboard usa para "Preventa".
const CHART_VIOLET: [number, number, number] = [124, 58, 237];

// online/taquillaDirecto reusan GOLD/GREEN (ya definidos arriba, son
// exactamente --chart-1/--chart-2) — evita declarar el mismo color dos veces.
const CHANNEL_COLORS = {
    online: GOLD,
    taquillaDirecto: GREEN,
    promotor: CHART_RED,
    cortesia: CHART_BLUE,
    preventa: CHART_VIOLET,
} as const;

const MARGIN = 16;

function todayLabel(): string {
    return new Date().toLocaleDateString("es-MX", { day: "2-digit", month: "long", year: "numeric" });
}

function drawHeader(doc: jsPDF, title: string, subtitle: string): number {
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFillColor(...BLACK);
    doc.rect(0, 0, pageWidth, 26, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(...GREEN);
    doc.text("mondo", MARGIN, 16.5);
    const mondoWidth = doc.getTextWidth("mondo");
    doc.setTextColor(...GOLD);
    doc.text("ticket", MARGIN + mondoWidth, 16.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(230, 230, 230);
    doc.text(todayLabel(), pageWidth - MARGIN, 16.5, { align: "right" });

    let y = 40;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(19);
    doc.setTextColor(...INK);
    doc.text(title, MARGIN, y);

    y += 7;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.setTextColor(...MUTED);
    doc.text(subtitle, MARGIN, y);

    y += 6;
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.6);
    doc.line(MARGIN, y, pageWidth - MARGIN, y);

    return y + 10;
}

function drawFooter(doc: jsPDF) {
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, pageHeight - 16, pageWidth - MARGIN, pageHeight - 16);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text("Generado por MondoTicket · Documento informativo, no válido como comprobante fiscal.", MARGIN, pageHeight - 10);
}

function sectionLabel(doc: jsPDF, y: number, label: string): number {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(166, 130, 31);
    doc.text(label.toUpperCase(), MARGIN, y);
    return y + 6;
}

type Row = { label: string; value: string; hint?: string };

function drawFieldGrid(doc: jsPDF, y: number, rows: Row[], columns = 2): number {
    const pageWidth = doc.internal.pageSize.getWidth();
    const contentWidth = pageWidth - MARGIN * 2;
    const colWidth = contentWidth / columns;

    rows.forEach((row, i) => {
        const col = i % columns;
        const rowIndex = Math.floor(i / columns);
        const x = MARGIN + col * colWidth;
        const rowY = y + rowIndex * 24;

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(...MUTED);
        doc.text(row.label.toUpperCase(), x, rowY);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.setTextColor(...INK);
        doc.text(row.value, x, rowY + 7);

        if (row.hint) {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8);
            doc.setTextColor(...MUTED);
            const hintLines = doc.splitTextToSize(row.hint, colWidth - 6);
            doc.text(hintLines, x, rowY + 12);
        }
    });

    const rowsUsed = Math.ceil(rows.length / columns);
    return y + rowsUsed * 24 + 4;
}

function drawKeyValueList(doc: jsPDF, y: number, rows: { label: string; value: string }[]): number {
    let cursorY = y;
    rows.forEach((row) => {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(...MUTED);
        doc.text(row.label.toUpperCase(), MARGIN, cursorY);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11.5);
        doc.setTextColor(...INK);
        doc.text(row.value, MARGIN, cursorY + 6);
        cursorY += 14;
    });
    return cursorY;
}

// Réplica impresa de la lista de barras de "Inventario en Tiempo Real"
// (OrganizationDashboard.tsx): swatch + label + valor exacto + % + una
// barra horizontal — nunca color solo, el número siempre está impreso.
function drawBarList(
    doc: jsPDF,
    y: number,
    rows: { label: string; value: string; pct: number; colorKey: keyof typeof CHANNEL_COLORS }[],
): number {
    const pageWidth = doc.internal.pageSize.getWidth();
    const contentWidth = pageWidth - MARGIN * 2;
    const barHeight = 2.4;
    let cursorY = y;

    rows.forEach((row) => {
        const color = CHANNEL_COLORS[row.colorKey];

        doc.setFillColor(...color);
        doc.roundedRect(MARGIN, cursorY - 3, 3, 3, 0.6, 0.6, "F");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(...INK);
        doc.text(row.label, MARGIN + 5.5, cursorY);

        doc.text(row.value, pageWidth - MARGIN - 14, cursorY, { align: "right" });

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(...MUTED);
        doc.text(`${row.pct}%`, pageWidth - MARGIN, cursorY, { align: "right" });

        const trackY = cursorY + 2.4;
        doc.setFillColor(...BORDER);
        doc.roundedRect(MARGIN, trackY, contentWidth, barHeight, barHeight / 2, barHeight / 2, "F");

        const fillWidth = Math.max(0, Math.min(contentWidth, (contentWidth * row.pct) / 100));
        if (fillWidth > 1) {
            doc.setFillColor(...color);
            doc.roundedRect(MARGIN, trackY, fillWidth, barHeight, barHeight / 2, barHeight / 2, "F");
        }

        cursorY += 11.5;
    });

    return cursorY + 2;
}

// Tabla genérica de filas (encabezado + datos, con paginación simple) para
// reportes del pipeline de ventas (semanal, por broker, lista filtrada de
// leads) — a diferencia de drawFieldGrid/drawKeyValueList (resúmenes de unas
// pocas cifras), esta es para un número variable de filas.
function drawTable(doc: jsPDF, startY: number, columns: { header: string; width: number }[], rows: string[][]): number {
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const rowHeight = 8;

    const drawColumnHeaders = (y: number) => {
        doc.setFillColor(...BLACK);
        doc.rect(MARGIN, y - 5.5, pageWidth - MARGIN * 2, 7.5, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        let x = MARGIN + 2;
        columns.forEach((col) => {
            doc.text(col.header.toUpperCase(), x, y);
            x += col.width;
        });
        return y + rowHeight;
    };

    let y = drawColumnHeaders(startY);

    rows.forEach((row, i) => {
        if (y > pageHeight - 24) {
            drawFooter(doc);
            doc.addPage();
            y = drawColumnHeaders(MARGIN + 6);
        }
        if (i % 2 === 1) {
            doc.setFillColor(250, 249, 246);
            doc.rect(MARGIN, y - 5.5, pageWidth - MARGIN * 2, rowHeight, "F");
        }
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(...INK);
        let x = MARGIN + 2;
        row.forEach((cell, colIndex) => {
            const col = columns[colIndex];
            const lines = doc.splitTextToSize(cell, col.width - 3);
            doc.text(lines[0] ?? "", x, y);
            x += col.width;
        });
        y += rowHeight;
    });

    return y;
}

export interface ReportTablePdfData {
    title: string;
    subtitle: string;
    columns: { header: string; width: number }[];
    rows: string[][];
    filename: string;
}

// Reusado por los 3 reportes exportables del pipeline de ventas (lista de
// leads filtrada, reporte semanal, reporte mensual por broker) — todos
// comparten la misma forma "título + subtítulo con el filtro aplicado +
// tabla de filas".
export function generateReportTablePdf(data: ReportTablePdfData) {
    const doc = new jsPDF({ unit: "mm", format: "letter" });
    const y = drawHeader(doc, data.title, data.subtitle);
    drawTable(doc, y, data.columns, data.rows);
    drawFooter(doc);
    doc.save(data.filename.endsWith(".pdf") ? data.filename : `${data.filename}.pdf`);
}

export interface ContractPdfData {
    orgName: string;
    legalName: string;
    rfc: string;
    address: string;
    contactName: string;
    createdAtLabel: string;
    feePercentage: string;
    paymentTerms: string;
    taquillaFeeLabel: string;
    taquillaFeeHint: string;
    preventaFeeLabel: string;
    preventaFeeHint: string;
    preventaDurationLabel: string;
    maxEventsPerMonthLabel: string;
    courtesyTicketsLabel: string;
    courtesyTicketsHint: string;
    holdDurationLabel: string;
}

export function generateContractPdf(data: ContractPdfData) {
    const doc = new jsPDF({ unit: "mm", format: "letter" });
    let y = drawHeader(doc, "Contrato y Convenio", data.orgName);

    y = sectionLabel(doc, y, "Estado del contrato");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(...GREEN);
    doc.text("Vigente", MARGIN, y + 6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(`Alta: ${data.createdAtLabel}`, MARGIN, y + 12);
    y += 22;

    y = sectionLabel(doc, y, "Términos comerciales");
    y = drawFieldGrid(doc, y, [
        { label: "Comisión (fee)", value: `${data.feePercentage}%`, hint: "Sobre el valor bruto de cada ticket emitido" },
        { label: "Plazo de pago", value: `${data.paymentTerms} días`, hint: "Días naturales posteriores al evento" },
        { label: "Fee en taquilla", value: data.taquillaFeeLabel, hint: data.taquillaFeeHint },
        { label: "Fee en preventa", value: data.preventaFeeLabel, hint: data.preventaFeeHint },
        { label: "Duración de preventa", value: data.preventaDurationLabel, hint: "Antes de la fecha de inicio de venta general de cada evento" },
        { label: "Eventos por mes", value: data.maxEventsPerMonthLabel, hint: "Máximo de eventos nuevos por mes calendario" },
        { label: "Cortesías por evento", value: data.courtesyTicketsLabel, hint: data.courtesyTicketsHint },
        { label: "Tiempo de reserva", value: data.holdDurationLabel, hint: "Antes de liberar boletos no pagados. No aplica a cortesías ni taquilla" },
    ]);

    y += 6;
    y = sectionLabel(doc, y, "Detalles del partner");
    y = drawKeyValueList(doc, y, [
        { label: "Nombre comercial", value: data.orgName },
        { label: "Razón social", value: data.legalName },
        { label: "RFC", value: data.rfc },
        { label: "Representante legal", value: data.contactName },
        { label: "Dirección fiscal", value: data.address },
    ]);

    drawFooter(doc);
    doc.save(`Contrato-${data.orgName.replace(/\s+/g, "-")}.pdf`);
}

export interface LiquidationPdfData {
    orgName: string;
    periodLabel: string;
    eventScopeLabel: string;
    totalCapacity: number;
    totalSold: number;
    soldPct: number;
    totalAvailable: number;
    availablePct: number;
    occupiedPct: number;
    totalRevenue: number;
    feePercentage: number;
    totalProfit: number;
    promoterCommissionTotal: number;
    netMargin: number;
    channelBreakdown: { label: string; count: number; colorKey: keyof typeof CHANNEL_COLORS }[];
    cortesiaReservedCount: number;
    cortesiaReservedPct: number;
    // Informativo, NO se mezcla en channelBreakdown: preventa es una capa
    // superpuesta (un boleto de preventa en línea ya está contado dentro
    // de "En línea" en channelBreakdown) — sumarlo ahí duplicaría el total
    // y corrompería los porcentajes de drawBarList.
    preventaCount: number;
    preventaOnlineCount: number;
    preventaTaquillaCount: number;
    peakLabel: string | null;
}

export function generateLiquidationSummaryPdf(data: LiquidationPdfData) {
    const doc = new jsPDF({ unit: "mm", format: "letter" });
    let y = drawHeader(doc, "Resumen de Liquidación", `${data.orgName} · ${data.periodLabel} · ${data.eventScopeLabel}`);

    // Las 4 cifras suman siempre data.totalCapacity — mostrar cortesía
    // reservada aparte evita que "vendidos + disponibles" no cuadre con
    // "boletos totales" cuando el contrato reserva cortesías sin usar.
    y = sectionLabel(doc, y, "Resumen de boletos");
    y = drawFieldGrid(doc, y, [
        { label: "Boletos totales", value: data.totalCapacity.toLocaleString("es-MX"), hint: "Capacidad de tus eventos" },
        { label: "Vendidos", value: data.totalSold.toLocaleString("es-MX"), hint: `${data.soldPct}% del total` },
        { label: "Cortesía reservada", value: data.cortesiaReservedCount.toLocaleString("es-MX"), hint: `${data.cortesiaReservedPct}% del total` },
        { label: "Disponibles", value: data.totalAvailable.toLocaleString("es-MX"), hint: `${data.availablePct}% del total` },
    ], 4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(`% de cupo usado (vendido + cortesía reservada): ${data.occupiedPct}%`, MARGIN, y);
    y += 10;

    y = sectionLabel(doc, y, "Resultados financieros");
    y = drawFieldGrid(doc, y, [
        { label: "Monto bruto", value: `$${data.totalRevenue.toLocaleString("es-MX")}`, hint: "Total generado en el periodo" },
        { label: "Fee de plataforma", value: `$${data.totalProfit.toLocaleString("es-MX")}`, hint: `${data.feePercentage}% · según tu convenio` },
        { label: "Comisión promotores", value: `$${data.promoterCommissionTotal.toLocaleString("es-MX")}`, hint: "Según convenio de cada promotor" },
        { label: "Margen neto", value: `$${data.netMargin.toLocaleString("es-MX")}`, hint: "Bruto - fee - comisión" },
    ], 2);

    y += 6;
    y = sectionLabel(doc, y, "Ventas por canal en el periodo");
    const channelTotal = data.channelBreakdown.reduce((s, r) => s + r.count, 0);
    y = drawBarList(doc, y, data.channelBreakdown.map((row) => ({
        label: row.label,
        value: row.count.toLocaleString("es-MX"),
        pct: channelTotal > 0 ? Math.round((row.count / channelTotal) * 100) : 0,
        colorKey: row.colorKey,
    })));

    if (data.preventaCount > 0) {
        doc.setFillColor(...CHART_VIOLET);
        doc.roundedRect(MARGIN, y - 3, 3, 3, 0.6, 0.6, "F");
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(...MUTED);
        doc.text(
            `De estas ventas, ${data.preventaCount.toLocaleString("es-MX")} fueron en preventa (${data.preventaOnlineCount.toLocaleString("es-MX")} en línea · ${data.preventaTaquillaCount.toLocaleString("es-MX")} taquilla)`,
            MARGIN + 5.5, y
        );
        y += 8;
    }

    if (data.peakLabel) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(...MUTED);
        doc.text(`Pico de ventas: ${data.peakLabel}`, MARGIN, y);
        y += 6;
    }

    y += 2;
    doc.setFillColor(250, 249, 246);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(MARGIN, y, doc.internal.pageSize.getWidth() - MARGIN * 2, 14, 2, 2, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...INK);
    const note = "La plataforma cobra por cada boleto emitido, sin importar si el cliente pagó con transferencia o efectivo.";
    const noteLines = doc.splitTextToSize(note, doc.internal.pageSize.getWidth() - MARGIN * 2 - 8);
    doc.text(noteLines, MARGIN + 4, y + 6);

    drawFooter(doc);
    doc.save(`Liquidacion-${data.orgName.replace(/\s+/g, "-")}.pdf`);
}
