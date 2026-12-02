import { useState } from "react";
import { LeadNeed } from "../../services/dataService";

// Compartido entre AdminLeads.tsx (super admin, puede resolver) y
// BrokerDashboard.tsx (un broker, solo puede ver/agregar las de sus propios
// leads) — las necesidades se cuentan como "hits" cuando se resuelven.
export function LeadNeedsPanel({ needs, canResolve, onAdd, onResolve }: {
    needs: LeadNeed[];
    canResolve: boolean;
    onAdd: (description: string) => Promise<void>;
    onResolve?: (id: string) => Promise<void>;
}) {
    const [description, setDescription] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const handleAdd = async () => {
        if (!description.trim() || submitting) return;
        setSubmitting(true);
        try {
            await onAdd(description.trim());
            setDescription("");
        } finally {
            setSubmitting(false);
        }
    };

    const open = needs.filter((n) => n.status === "open");
    const resolved = needs.filter((n) => n.status === "resolved");

    return (
        <div className="space-y-3">
            <div className="flex gap-2">
                <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAdd(); } }}
                    placeholder="Describe la necesidad..."
                    className="flex-1 px-3 py-2.5 rounded-xl border-2 border-border bg-background outline-none text-sm"
                />
                <button type="button" onClick={handleAdd} disabled={submitting} className="px-4 py-2.5 bg-primary text-white rounded-xl font-bold text-sm disabled:opacity-60">
                    Agregar
                </button>
            </div>
            <div className="space-y-2">
                {open.length === 0 && resolved.length === 0 && (
                    <p className="text-xs text-muted-foreground italic">Sin necesidades registradas.</p>
                )}
                {open.map((n) => (
                    <div key={n.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/10">
                        <p className="text-sm">{n.description}</p>
                        {canResolve && onResolve && (
                            <button type="button" onClick={() => onResolve(n.id)} className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold bg-success/10 text-success hover:bg-success/20">
                                Marcar resuelta
                            </button>
                        )}
                    </div>
                ))}
                {resolved.map((n) => (
                    <div key={n.id} className="p-3 rounded-xl border border-border bg-secondary/5 opacity-70">
                        <p className="text-sm line-through">{n.description}</p>
                        {n.resolvedAt && <p className="text-xs text-muted-foreground">Resuelta el {new Date(n.resolvedAt).toLocaleDateString("es-MX")}</p>}
                    </div>
                ))}
            </div>
        </div>
    );
}
