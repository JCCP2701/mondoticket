// Exportación CSV genérica para reportes del panel admin — siempre exporta
// exactamente las filas que el llamador ya filtró/calculó, nunca un dataset
// propio sin filtrar.
function escapeCsvCell(value: string | number): string {
    const str = String(value);
    if (/[",\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
    const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(","));
    const csv = "﻿" + lines.join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}
