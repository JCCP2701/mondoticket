import { useState } from "react";
import { X } from "lucide-react";
import { LeadFieldDefinition } from "../../services/dataService";

// Compartido entre AdminLeads.tsx (super admin) y BrokerDashboard.tsx (un
// broker subiendo su propio prospecto) — un campo por cada LeadFieldDefinition
// configurada, sin hardcodear cuáles existen.
export function DynamicFieldInput({ field, value, onChange }: {
    field: LeadFieldDefinition;
    value: string;
    onChange: (value: string) => void;
}) {
    const baseClass = "w-full px-3 py-2.5 rounded-xl border-2 border-border bg-background outline-none text-sm";
    if (field.fieldType === "textarea") {
        return <textarea value={value} onChange={(e) => onChange(e.target.value)} className={baseClass} rows={3} />;
    }
    if (field.fieldType === "select") {
        return (
            <select value={value} onChange={(e) => onChange(e.target.value)} className={baseClass}>
                <option value="">Selecciona...</option>
                {(field.options ?? []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
            </select>
        );
    }
    const typeMap: Record<string, string> = { number: "number", email: "email", phone: "tel", date: "date" };
    return (
        <input
            type={typeMap[field.fieldType] ?? "text"}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={baseClass}
        />
    );
}

export function LeadFormModal({ title, fields, initialValues, onClose, onSave, extraContent, parseError }: {
    title: string;
    fields: LeadFieldDefinition[];
    initialValues: Record<string, string>;
    onClose: () => void;
    onSave: (values: Record<string, string>) => Promise<void>;
    // Contenido extra entre los campos dinámicos y el botón de guardar (ej.
    // el selector de broker que solo usa AdminLeads.tsx).
    extraContent?: React.ReactNode;
    parseError?: (err: any) => string;
}) {
    const [values, setValues] = useState<Record<string, string>>(initialValues);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const missing = fields.find((f) => f.required && !(values[f.fieldKey] ?? "").trim());
        if (missing) {
            setError(`El campo "${missing.label}" es obligatorio.`);
            return;
        }
        setSaving(true);
        setError("");
        try {
            await onSave(values);
            onClose();
        } catch (err: any) {
            setError(parseError ? parseError(err) : (err?.message || "No se pudo guardar."));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
            <div className="bg-card rounded-2xl border border-border shadow-xl p-8 max-w-lg w-full space-y-5 max-h-[85vh] overflow-y-auto">
                <div className="flex justify-between items-center">
                    <h3 className="text-xl font-bold">{title}</h3>
                    <button onClick={onClose} className="p-2 hover:bg-secondary rounded-lg"><X className="w-4 h-4" /></button>
                </div>
                <form onSubmit={handleSubmit} className="space-y-4">
                    {fields.map((field) => (
                        <div key={field.id}>
                            <label className="text-sm font-bold text-muted-foreground mb-2 block">
                                {field.label}{field.required && <span className="text-red-500"> *</span>}
                            </label>
                            <DynamicFieldInput
                                field={field}
                                value={values[field.fieldKey] ?? ""}
                                onChange={(v) => setValues((prev) => ({ ...prev, [field.fieldKey]: v }))}
                            />
                        </div>
                    ))}
                    {extraContent}
                    {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}
                    <button type="submit" disabled={saving} className="w-full py-3 bg-primary text-white rounded-xl font-bold disabled:opacity-60">
                        {saving ? "Guardando..." : "Guardar"}
                    </button>
                </form>
            </div>
        </div>
    );
}
