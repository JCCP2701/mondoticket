import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
    Plus, X, Settings, Pencil, Trash2, ArrowUp, ArrowDown, ExternalLink,
    Target, GripVertical,
} from "lucide-react";
import {
    dataService, Lead, LeadFieldDefinition, LeadFieldType, LeadOrgFieldMapping, LeadPipelineStage,
} from "../../services/dataService";

const FIELD_TYPE_LABELS: Record<LeadFieldType, string> = {
    text: "Texto corto",
    textarea: "Texto largo",
    number: "Número",
    email: "Correo",
    phone: "Teléfono",
    date: "Fecha",
    select: "Lista de opciones",
};

const ORG_FIELD_LABELS: Record<LeadOrgFieldMapping, string> = {
    name: "Nombre de la empresa (organizations.name)",
    legal_name: "Razón social",
    rfc: "RFC",
    address: "Dirección",
    contact_name: "Nombre de contacto",
    contact_email: "Correo de contacto",
    contact_phone: "Teléfono de contacto",
};

const STAGE_TYPE_LABELS: Record<LeadPipelineStage['stageType'], string> = {
    open: "En proceso",
    won: "Ganado (convierte a organización)",
    lost: "Perdido",
};

function slugify(label: string, taken: Set<string>): string {
    const base = label
        .normalize("NFD").replace(/[̀-ͯ]/g, "")
        .toLowerCase().trim()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "") || "campo";
    let key = base;
    let n = 2;
    while (taken.has(key)) {
        key = `${base}_${n}`;
        n += 1;
    }
    return key;
}

function friendlyError(err: any, fallback: string): string {
    const message = String(err?.message ?? "");
    if (message.includes("LEAD_MISSING_ORG_NAME")) {
        return 'Para mover este lead a una etapa "ganado" necesitas llenar el campo mapeado a "Nombre de la empresa".';
    }
    if (err?.code === "23503") {
        return "No se puede eliminar: todavía hay leads usando este registro. Muévelos o elimínalos primero.";
    }
    return message || fallback;
}

// ─── Formulario dinámico (un campo por cada LeadFieldDefinition) ───────────
function DynamicFieldInput({ field, value, onChange }: {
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

function LeadFormModal({ title, fields, initialValues, onClose, onSave }: {
    title: string;
    fields: LeadFieldDefinition[];
    initialValues: Record<string, string>;
    onClose: () => void;
    onSave: (values: Record<string, string>) => Promise<void>;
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
            setError(friendlyError(err, "No se pudo guardar el lead."));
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
                    {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}
                    <button type="submit" disabled={saving} className="w-full py-3 bg-primary text-white rounded-xl font-bold disabled:opacity-60">
                        {saving ? "Guardando..." : "Guardar"}
                    </button>
                </form>
            </div>
        </div>
    );
}

// ─── Tarjeta del kanban ─────────────────────────────────────────────────────
function LeadCard({ lead, stages, fields, onMove, onEdit, onDelete }: {
    lead: Lead;
    stages: LeadPipelineStage[];
    fields: LeadFieldDefinition[];
    onMove: (stageId: string) => void;
    onEdit: () => void;
    onDelete: () => void;
}) {
    const cardFields = fields.filter((f) => f.showOnCard);
    return (
        <div className="bg-card rounded-xl border border-border p-4 space-y-3 shadow-sm">
            <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-sm leading-snug">{lead.displayName}</p>
                <div className="flex items-center gap-1 shrink-0">
                    <button onClick={onEdit} className="p-1.5 hover:bg-secondary rounded-lg text-muted-foreground" title="Editar">
                        <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={onDelete} className="p-1.5 hover:bg-red-50 hover:text-red-600 rounded-lg text-muted-foreground" title="Eliminar">
                        <Trash2 className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>

            {cardFields.length > 0 && (
                <div className="space-y-1">
                    {cardFields.map((f) => {
                        const v = lead.customFields[f.fieldKey];
                        if (!v) return null;
                        return (
                            <p key={f.id} className="text-xs text-muted-foreground truncate">
                                <span className="font-semibold">{f.label}:</span> {v}
                            </p>
                        );
                    })}
                </div>
            )}

            {lead.convertedOrganizationId ? (
                <Link to="/admin/organizations" className="flex items-center gap-1.5 text-xs font-bold text-success hover:underline">
                    <ExternalLink className="w-3.5 h-3.5" /> Convertido · Ver organización
                </Link>
            ) : (
                <select
                    value={lead.stageId}
                    onChange={(e) => onMove(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border-2 border-border bg-background outline-none text-xs font-semibold"
                >
                    {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
            )}
        </div>
    );
}

// ─── Configuración del pipeline (etapas + campos) ──────────────────────────
function StageRow({ stage, onChanged }: { stage: LeadPipelineStage; onChanged: () => void }) {
    const [name, setName] = useState(stage.name);
    const [stageType, setStageType] = useState(stage.stageType);
    const [color, setColor] = useState(stage.color ?? "#94a3b8");
    const [error, setError] = useState("");

    const handleSave = async () => {
        try {
            await dataService.updateLeadPipelineStage(stage.id, { name, stageType, color });
            setError("");
            onChanged();
        } catch (err: any) {
            setError(friendlyError(err, "No se pudo guardar la etapa."));
        }
    };

    const handleDelete = async () => {
        if (!confirm(`¿Eliminar la etapa "${stage.name}"?`)) return;
        try {
            await dataService.deleteLeadPipelineStage(stage.id);
            onChanged();
        } catch (err: any) {
            setError(friendlyError(err, "No se pudo eliminar la etapa."));
        }
    };

    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2 p-3 rounded-xl border border-border bg-secondary/10">
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-8 h-8 rounded-lg border border-border shrink-0" />
                <input value={name} onChange={(e) => setName(e.target.value)} onBlur={handleSave} className="flex-1 px-2 py-1.5 rounded-lg border border-border bg-background text-sm font-semibold outline-none" />
                <select value={stageType} onChange={(e) => { setStageType(e.target.value as LeadPipelineStage['stageType']); }} onBlur={handleSave} className="px-2 py-1.5 rounded-lg border border-border bg-background text-xs outline-none">
                    {(Object.keys(STAGE_TYPE_LABELS) as LeadPipelineStage['stageType'][]).map((t) => <option key={t} value={t}>{STAGE_TYPE_LABELS[t]}</option>)}
                </select>
                <button onClick={handleDelete} className="p-1.5 hover:bg-red-50 hover:text-red-600 rounded-lg text-muted-foreground shrink-0" title="Eliminar etapa">
                    <Trash2 className="w-4 h-4" />
                </button>
            </div>
            {error && <p className="text-xs text-red-600 px-1">{error}</p>}
        </div>
    );
}

function FieldRow({ field, allFields, onChanged }: { field: LeadFieldDefinition; allFields: LeadFieldDefinition[]; onChanged: () => void }) {
    const [label, setLabel] = useState(field.label);
    const [fieldType, setFieldType] = useState(field.fieldType);
    const [optionsText, setOptionsText] = useState((field.options ?? []).join(", "));
    const [mapsTo, setMapsTo] = useState<LeadOrgFieldMapping | "">(field.mapsToOrgField ?? "");
    const [required, setRequired] = useState(field.required);
    const [showOnCard, setShowOnCard] = useState(field.showOnCard);
    const [error, setError] = useState("");

    const otherMappings = new Set(allFields.filter((f) => f.id !== field.id).map((f) => f.mapsToOrgField).filter(Boolean));

    const handleSave = async (overrides: Partial<{ required: boolean; showOnCard: boolean }> = {}) => {
        const nextRequired = overrides.required ?? required;
        const nextShowOnCard = overrides.showOnCard ?? showOnCard;
        try {
            await dataService.updateLeadField(field.id, {
                label,
                fieldType,
                options: fieldType === "select" ? optionsText.split(",").map((o) => o.trim()).filter(Boolean) : null,
                mapsToOrgField: mapsTo || null,
                required: nextRequired,
                showOnCard: nextShowOnCard,
            });
            setError("");
            onChanged();
        } catch (err: any) {
            setError(friendlyError(err, "No se pudo guardar el campo."));
        }
    };

    const handleDelete = async () => {
        if (!confirm(`¿Eliminar el campo "${field.label}"? Los leads que ya tengan un valor ahí dejarán de mostrarlo.`)) return;
        try {
            await dataService.deleteLeadField(field.id);
            onChanged();
        } catch (err: any) {
            setError(friendlyError(err, "No se pudo eliminar el campo."));
        }
    };

    return (
        <div className="p-3 rounded-xl border border-border bg-secondary/10 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
                <input value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => handleSave()} className="flex-1 min-w-[140px] px-2 py-1.5 rounded-lg border border-border bg-background text-sm font-semibold outline-none" />
                <select value={fieldType} onChange={(e) => { setFieldType(e.target.value as LeadFieldType); }} onBlur={() => handleSave()} className="px-2 py-1.5 rounded-lg border border-border bg-background text-xs outline-none">
                    {(Object.keys(FIELD_TYPE_LABELS) as LeadFieldType[]).map((t) => <option key={t} value={t}>{FIELD_TYPE_LABELS[t]}</option>)}
                </select>
                <select value={mapsTo} onChange={(e) => { setMapsTo(e.target.value as LeadOrgFieldMapping | ""); }} onBlur={() => handleSave()} className="px-2 py-1.5 rounded-lg border border-border bg-background text-xs outline-none max-w-[220px]">
                    <option value="">No mapea a organización</option>
                    {(Object.keys(ORG_FIELD_LABELS) as LeadOrgFieldMapping[]).map((k) => (
                        <option key={k} value={k} disabled={otherMappings.has(k) && mapsTo !== k}>{ORG_FIELD_LABELS[k]}</option>
                    ))}
                </select>
                <button onClick={handleDelete} className="p-1.5 hover:bg-red-50 hover:text-red-600 rounded-lg text-muted-foreground" title="Eliminar campo">
                    <Trash2 className="w-4 h-4" />
                </button>
            </div>
            {fieldType === "select" && (
                <input
                    value={optionsText}
                    onChange={(e) => setOptionsText(e.target.value)}
                    onBlur={() => handleSave()}
                    placeholder="Opciones separadas por coma"
                    className="w-full px-2 py-1.5 rounded-lg border border-border bg-background text-xs outline-none"
                />
            )}
            <div className="flex items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={required} onChange={(e) => { setRequired(e.target.checked); handleSave({ required: e.target.checked }); }} /> Obligatorio
                </label>
                <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={showOnCard} onChange={(e) => { setShowOnCard(e.target.checked); handleSave({ showOnCard: e.target.checked }); }} /> Mostrar en tarjeta
                </label>
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
    );
}

function PipelineConfigModal({ stages, fields, onClose, onChanged }: {
    stages: LeadPipelineStage[];
    fields: LeadFieldDefinition[];
    onClose: () => void;
    onChanged: () => void;
}) {
    const [tab, setTab] = useState<"stages" | "fields">("stages");
    const [newStageName, setNewStageName] = useState("");
    const [newFieldLabel, setNewFieldLabel] = useState("");
    const [error, setError] = useState("");

    const handleAddStage = async () => {
        if (!newStageName.trim()) return;
        try {
            await dataService.createLeadPipelineStage({
                name: newStageName.trim(),
                stageType: "open",
                sortOrder: stages.length,
            });
            setNewStageName("");
            onChanged();
        } catch (err: any) {
            setError(friendlyError(err, "No se pudo crear la etapa."));
        }
    };

    const handleAddField = async () => {
        if (!newFieldLabel.trim()) return;
        const taken = new Set(fields.map((f) => f.fieldKey));
        try {
            await dataService.createLeadField({
                fieldKey: slugify(newFieldLabel.trim(), taken),
                label: newFieldLabel.trim(),
                fieldType: "text",
                required: false,
                showOnCard: false,
                sortOrder: fields.length,
            });
            setNewFieldLabel("");
            onChanged();
        } catch (err: any) {
            setError(friendlyError(err, "No se pudo crear el campo."));
        }
    };

    const moveStage = async (index: number, dir: -1 | 1) => {
        const target = index + dir;
        if (target < 0 || target >= stages.length) return;
        const reordered = [...stages];
        [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
        await dataService.reorderLeadPipelineStages(reordered.map((s) => s.id));
        onChanged();
    };

    return (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
            <div className="bg-card rounded-2xl border border-border shadow-xl p-8 max-w-2xl w-full space-y-5 max-h-[85vh] overflow-y-auto">
                <div className="flex justify-between items-center">
                    <h3 className="text-xl font-bold flex items-center gap-2"><Settings className="w-5 h-5" /> Configurar pipeline</h3>
                    <button onClick={onClose} className="p-2 hover:bg-secondary rounded-lg"><X className="w-4 h-4" /></button>
                </div>

                <div className="flex gap-2 border-b border-border">
                    <button onClick={() => setTab("stages")} className={`px-4 py-2 text-sm font-bold border-b-2 ${tab === "stages" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>Etapas</button>
                    <button onClick={() => setTab("fields")} className={`px-4 py-2 text-sm font-bold border-b-2 ${tab === "fields" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>Campos</button>
                </div>

                {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

                {tab === "stages" ? (
                    <div className="space-y-3">
                        {stages.map((stage, i) => (
                            <div key={stage.id} className="flex items-center gap-2">
                                <div className="flex flex-col">
                                    <button onClick={() => moveStage(i, -1)} disabled={i === 0} className="p-0.5 disabled:opacity-20"><ArrowUp className="w-3.5 h-3.5" /></button>
                                    <button onClick={() => moveStage(i, 1)} disabled={i === stages.length - 1} className="p-0.5 disabled:opacity-20"><ArrowDown className="w-3.5 h-3.5" /></button>
                                </div>
                                <div className="flex-1"><StageRow stage={stage} onChanged={onChanged} /></div>
                            </div>
                        ))}
                        <div className="flex gap-2 pt-2">
                            <input value={newStageName} onChange={(e) => setNewStageName(e.target.value)} placeholder="Nombre de la nueva etapa" className="flex-1 px-3 py-2.5 rounded-xl border-2 border-border bg-background outline-none text-sm" />
                            <button onClick={handleAddStage} className="flex items-center gap-1.5 px-4 py-2.5 bg-primary text-white rounded-xl font-bold text-sm"><Plus className="w-4 h-4" /> Agregar</button>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {fields.map((field) => <FieldRow key={field.id} field={field} allFields={fields} onChanged={onChanged} />)}
                        <div className="flex gap-2 pt-2">
                            <input value={newFieldLabel} onChange={(e) => setNewFieldLabel(e.target.value)} placeholder="Nombre del nuevo campo" className="flex-1 px-3 py-2.5 rounded-xl border-2 border-border bg-background outline-none text-sm" />
                            <button onClick={handleAddField} className="flex items-center gap-1.5 px-4 py-2.5 bg-primary text-white rounded-xl font-bold text-sm"><Plus className="w-4 h-4" /> Agregar</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

// ─── Página principal ──────────────────────────────────────────────────────
export default function AdminLeads() {
    const [stages, setStages] = useState<LeadPipelineStage[]>([]);
    const [fields, setFields] = useState<LeadFieldDefinition[]>([]);
    const [leads, setLeads] = useState<Lead[]>([]);
    const [loading, setLoading] = useState(true);
    const [showConfig, setShowConfig] = useState(false);
    const [showNewLead, setShowNewLead] = useState(false);
    const [editingLead, setEditingLead] = useState<Lead | null>(null);
    const [boardError, setBoardError] = useState("");

    const load = () => {
        Promise.all([
            dataService.getLeadPipelineStages(),
            dataService.getLeadFields(),
            dataService.getLeads(),
        ]).then(([s, f, l]) => {
            setStages(s);
            setFields(f);
            setLeads(l);
            setLoading(false);
        });
    };

    useEffect(() => { load(); }, []);

    const handleMove = async (leadId: string, stageId: string) => {
        setBoardError("");
        try {
            await dataService.updateLead(leadId, { stageId });
            load();
        } catch (err: any) {
            setBoardError(friendlyError(err, "No se pudo mover el lead."));
        }
    };

    const handleDeleteLead = async (leadId: string) => {
        if (!confirm("¿Eliminar este lead? Esta acción no se puede deshacer.")) return;
        await dataService.deleteLead(leadId);
        load();
    };

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <div className="flex justify-between items-end flex-wrap gap-4">
                <div className="flex flex-col gap-1">
                    <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
                        <Target className="w-8 h-8 text-primary" /> Pipeline de Ventas
                    </h1>
                    <p className="text-muted-foreground">Da seguimiento a leads y prospectos hasta convertirlos en organizaciones (clientes).</p>
                </div>
                <div className="flex items-center gap-3">
                    <button onClick={() => setShowConfig(true)} className="flex items-center gap-2 px-4 py-3 border-2 border-border rounded-xl font-bold text-sm hover:bg-secondary/40">
                        <Settings className="w-4 h-4" /> Configurar pipeline
                    </button>
                    <button onClick={() => setShowNewLead(true)} className="flex items-center gap-2 px-6 py-3 bg-primary text-white rounded-xl font-bold hover:scale-105 transition-all shadow-lg shadow-primary/20">
                        <Plus className="w-5 h-5" /> Nuevo Lead
                    </button>
                </div>
            </div>

            {boardError && <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{boardError}</div>}

            {loading && <p className="text-sm text-muted-foreground">Cargando...</p>}

            {!loading && stages.length === 0 && (
                <div className="bg-card rounded-2xl border border-border p-12 text-center">
                    <GripVertical className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-30" />
                    <p className="text-muted-foreground">Todavía no hay etapas configuradas. Crea la primera desde "Configurar pipeline".</p>
                </div>
            )}

            {!loading && stages.length > 0 && (
                <div className="flex gap-4 overflow-x-auto pb-4">
                    {stages.map((stage) => {
                        const stageLeads = leads.filter((l) => l.stageId === stage.id);
                        return (
                            <div key={stage.id} className="shrink-0 w-[280px] bg-secondary/10 rounded-2xl p-3 space-y-3">
                                <div className="flex items-center gap-2 px-1">
                                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: stage.color ?? '#94a3b8' }} />
                                    <h3 className="font-bold text-sm flex-1">{stage.name}</h3>
                                    <span className="text-xs text-muted-foreground font-bold">{stageLeads.length}</span>
                                </div>
                                <div className="space-y-3">
                                    {stageLeads.map((lead) => (
                                        <LeadCard
                                            key={lead.id}
                                            lead={lead}
                                            stages={stages}
                                            fields={fields}
                                            onMove={(stageId) => handleMove(lead.id, stageId)}
                                            onEdit={() => setEditingLead(lead)}
                                            onDelete={() => handleDeleteLead(lead.id)}
                                        />
                                    ))}
                                    {stageLeads.length === 0 && (
                                        <p className="text-xs text-muted-foreground italic px-1">Sin leads en esta etapa.</p>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {showNewLead && (
                <LeadFormModal
                    title="Nuevo Lead"
                    fields={fields}
                    initialValues={{}}
                    onClose={() => setShowNewLead(false)}
                    onSave={async (values) => {
                        const firstStage = [...stages].sort((a, b) => a.sortOrder - b.sortOrder)[0];
                        if (!firstStage) throw new Error("Configura al menos una etapa antes de crear un lead.");
                        await dataService.createLead({ stageId: firstStage.id, customFields: values });
                        load();
                    }}
                />
            )}

            {editingLead && (
                <LeadFormModal
                    title="Editar Lead"
                    fields={fields}
                    initialValues={editingLead.customFields}
                    onClose={() => setEditingLead(null)}
                    onSave={async (values) => {
                        await dataService.updateLead(editingLead.id, { customFields: values });
                        load();
                    }}
                />
            )}

            {showConfig && (
                <PipelineConfigModal
                    stages={stages}
                    fields={fields}
                    onClose={() => setShowConfig(false)}
                    onChanged={load}
                />
            )}
        </div>
    );
}
