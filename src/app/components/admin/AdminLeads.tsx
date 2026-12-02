import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
    Plus, X, Settings, Pencil, Trash2, ArrowUp, ArrowDown, ExternalLink,
    Target, GripVertical, ChevronDown, ChevronUp, MessageSquare, Download, FileText,
    Inbox, TrendingUp, Mail, Phone, Calendar, Hash, AlignLeft, List, User,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import {
    dataService, Lead, LeadFieldDefinition, LeadFieldType, LeadNeed, LeadOrgFieldMapping,
    LeadPipelineStage, LeadStageHistoryEntry,
} from "../../services/dataService";
import { AuthUser } from "../../context/AuthContext";
import { LeadFormModal } from "../shared/LeadFieldsForm";
import { LeadNeedsPanel } from "../shared/LeadNeedsPanel";
import { StatCard } from "../shared/dashboard/StatCard";
import { StatCardGrid } from "../shared/dashboard/StatCardGrid";
import { ChartCard } from "../shared/dashboard/ChartCard";
import { ChartTooltip, ChartTooltipContent, type ChartConfig } from "../ui/chart";
import { downloadCsv } from "../../lib/csv";
import { generateReportTablePdf } from "../../lib/pdf";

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

const FIELD_ICONS: Record<LeadFieldType, typeof Mail> = {
    text: User,
    textarea: AlignLeft,
    number: Hash,
    email: Mail,
    phone: Phone,
    date: Calendar,
    select: List,
};

function initials(name: string): string {
    const parts = name.trim().split(/\s+/);
    return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
}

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

function fmtDate(iso: string | undefined | null): string {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" });
}

function startOfWeek(d: Date): Date {
    const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const day = (date.getDay() + 6) % 7; // 0 = lunes
    date.setDate(date.getDate() - day);
    return date;
}

// ─── Tarjeta del kanban ─────────────────────────────────────────────────────
function LeadCard({
    lead, stages, stageColor, fields, brokerName, openNeedsCount, isDragging,
    onDragStart, onDragEnd, onMove, onEdit, onDelete, onOpenNeeds,
}: {
    lead: Lead;
    stages: LeadPipelineStage[];
    stageColor: string;
    fields: LeadFieldDefinition[];
    brokerName: string | null;
    openNeedsCount: number;
    isDragging: boolean;
    onDragStart: () => void;
    onDragEnd: () => void;
    onMove: (stageId: string) => void;
    onEdit: () => void;
    onDelete: () => void;
    onOpenNeeds: () => void;
}) {
    // El campo mapeado a "name" ya se ve como título de la tarjeta (displayName);
    // repetirlo abajo con su label sería redundante.
    const cardFields = fields.filter((f) => f.showOnCard && f.mapsToOrgField !== "name");
    return (
        <div
            draggable
            onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", lead.id); onDragStart(); }}
            onDragEnd={onDragEnd}
            style={{ borderLeftColor: stageColor, borderLeftWidth: 3, opacity: isDragging ? 0.4 : 1 }}
            className="group bg-card rounded-xl border border-border p-4 space-y-3 shadow-sm cursor-grab active:cursor-grabbing transition-opacity"
        >
            <div className="flex items-start gap-2">
                <GripVertical className="w-3.5 h-3.5 text-muted-foreground/40 mt-0.5 shrink-0" />
                <p className="font-bold text-sm leading-snug flex-1">{lead.displayName}</p>
                <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={onEdit} className="p-1.5 hover:bg-secondary rounded-lg text-muted-foreground" title="Editar">
                        <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={onDelete} className="p-1.5 hover:bg-red-50 hover:text-red-600 rounded-lg text-muted-foreground" title="Eliminar">
                        <Trash2 className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>

            {brokerName && (
                <div className="flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center shrink-0">{initials(brokerName)}</span>
                    <span className="text-xs text-muted-foreground truncate">{brokerName}</span>
                </div>
            )}

            {cardFields.length > 0 && (
                <div className="space-y-1.5">
                    {cardFields.map((f) => {
                        const v = lead.customFields[f.fieldKey];
                        if (!v) return null;
                        const Icon = FIELD_ICONS[f.fieldType];
                        return (
                            <div key={f.id} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Icon className="w-3 h-3 shrink-0 opacity-60" />
                                <span className="truncate">{v}</span>
                            </div>
                        );
                    })}
                </div>
            )}

            <button onClick={onOpenNeeds} className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
                <MessageSquare className="w-3.5 h-3.5" /> Necesidades{openNeedsCount > 0 && <span className="px-1.5 py-0.5 rounded-full bg-warning/15 text-warning">{openNeedsCount}</span>}
            </button>

            {lead.convertedOrganizationId ? (
                <Link to="/admin/organizations" className="flex items-center gap-1.5 text-xs font-bold text-success hover:underline">
                    <ExternalLink className="w-3.5 h-3.5" /> Convertido · Ver organización
                </Link>
            ) : (
                <select
                    value={lead.stageId}
                    onChange={(e) => onMove(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background outline-none text-xs font-semibold text-muted-foreground"
                >
                    {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
            )}
        </div>
    );
}

// ─── Necesidades de un lead (modal) ─────────────────────────────────────────
function NeedsModal({ lead, needs, onClose, onAdd, onResolve }: {
    lead: Lead;
    needs: LeadNeed[];
    onClose: () => void;
    onAdd: (description: string) => Promise<void>;
    onResolve: (id: string) => Promise<void>;
}) {
    return (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
            <div className="bg-card rounded-2xl border border-border shadow-xl p-8 max-w-lg w-full space-y-5 max-h-[85vh] overflow-y-auto">
                <div className="flex justify-between items-center">
                    <h3 className="text-xl font-bold">Necesidades · {lead.displayName}</h3>
                    <button onClick={onClose} className="p-2 hover:bg-secondary rounded-lg"><X className="w-4 h-4" /></button>
                </div>
                <LeadNeedsPanel needs={needs} canResolve onAdd={onAdd} onResolve={onResolve} />
            </div>
        </div>
    );
}

// ─── Pendientes de validar (subidos por un broker) ─────────────────────────
function PendingLeadRow({ lead, fields, brokerName, onApprove, onReject }: {
    lead: Lead;
    fields: LeadFieldDefinition[];
    brokerName: string | null;
    onApprove: () => void;
    onReject: (reason: string) => void;
}) {
    const [showReject, setShowReject] = useState(false);
    const [reason, setReason] = useState("");
    const cardFields = fields.filter((f) => f.showOnCard);

    return (
        <div className="p-4 rounded-xl border-2 border-dashed border-warning/40 bg-warning/5 space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                    <p className="font-bold text-sm">{lead.displayName}</p>
                    {brokerName && <p className="text-xs text-muted-foreground">Subido por: <span className="font-semibold">{brokerName}</span></p>}
                    {cardFields.map((f) => {
                        const v = lead.customFields[f.fieldKey];
                        if (!v) return null;
                        return <p key={f.id} className="text-xs text-muted-foreground"><span className="font-semibold">{f.label}:</span> {v}</p>;
                    })}
                </div>
                <div className="flex gap-2 shrink-0">
                    <button type="button" onClick={onApprove} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-success/10 text-success hover:bg-success/20">Aprobar</button>
                    <button type="button" onClick={() => setShowReject(!showReject)} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-50 text-red-600 hover:bg-red-100">Rechazar</button>
                </div>
            </div>
            {showReject && (
                <div className="flex gap-2">
                    <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (opcional)" className="flex-1 px-3 py-2 rounded-lg border border-border bg-background text-xs outline-none" />
                    <button type="button" onClick={() => onReject(reason)} className="px-3 py-2 rounded-lg text-xs font-bold bg-red-600 text-white">Confirmar rechazo</button>
                </div>
            )}
        </div>
    );
}

function RejectedLeadsList({ leads }: { leads: Lead[] }) {
    const [open, setOpen] = useState(false);
    if (leads.length === 0) return null;
    return (
        <div>
            <button type="button" onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
                {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />} Ver rechazados ({leads.length})
            </button>
            {open && (
                <div className="mt-2 space-y-2">
                    {leads.map((l) => (
                        <div key={l.id} className="p-3 rounded-xl border border-border bg-secondary/5 text-xs">
                            <p className="font-bold">{l.displayName}</p>
                            {l.rejectionReason && <p className="text-muted-foreground mt-0.5">Motivo: {l.rejectionReason}</p>}
                        </div>
                    ))}
                </div>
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
    const [tab, setTab] = useState<"tablero" | "reportes">("tablero");
    const [stages, setStages] = useState<LeadPipelineStage[]>([]);
    const [fields, setFields] = useState<LeadFieldDefinition[]>([]);
    const [leads, setLeads] = useState<Lead[]>([]);
    const [stageHistory, setStageHistory] = useState<LeadStageHistoryEntry[]>([]);
    const [needs, setNeeds] = useState<LeadNeed[]>([]);
    const [brokers, setBrokers] = useState<AuthUser[]>([]);
    const [loading, setLoading] = useState(true);
    const [showConfig, setShowConfig] = useState(false);
    const [showNewLead, setShowNewLead] = useState(false);
    const [newLeadBrokerId, setNewLeadBrokerId] = useState("");
    const [editingLead, setEditingLead] = useState<Lead | null>(null);
    const [editLeadBrokerId, setEditLeadBrokerId] = useState("");
    const [needsModalLead, setNeedsModalLead] = useState<Lead | null>(null);
    const [boardError, setBoardError] = useState("");
    const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
    const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);

    const [nameFilter, setNameFilter] = useState("");
    const [createdFrom, setCreatedFrom] = useState("");
    const [createdTo, setCreatedTo] = useState("");
    const [closedFrom, setClosedFrom] = useState("");
    const [closedTo, setClosedTo] = useState("");

    const [reportBrokerId, setReportBrokerId] = useState("");
    const [reportMonth, setReportMonth] = useState(() => new Date().toISOString().slice(0, 7));

    const load = () => {
        Promise.all([
            dataService.getLeadPipelineStages(),
            dataService.getLeadFields(),
            dataService.getLeads(),
            dataService.getLeadStageHistory(),
            dataService.getLeadNeeds(),
            dataService.getUsers(),
        ]).then(([s, f, l, h, n, users]) => {
            setStages(s);
            setFields(f);
            setLeads(l);
            setStageHistory(h);
            setNeeds(n);
            setBrokers(users.filter((u) => u.role === "broker"));
            setLoading(false);
        });
    };

    useEffect(() => { load(); }, []);

    const stageNameById = useMemo(() => new Map(stages.map((s) => [s.id, s.name])), [stages]);
    const stageTypeById = useMemo(() => new Map(stages.map((s) => [s.id, s.stageType])), [stages]);
    const brokerNameById = useMemo(() => new Map(brokers.map((b) => [b.id, b.name])), [brokers]);
    const leadById = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
    const needsByLead = useMemo(() => {
        const map = new Map<string, LeadNeed[]>();
        for (const n of needs) {
            if (!map.has(n.leadId)) map.set(n.leadId, []);
            map.get(n.leadId)!.push(n);
        }
        return map;
    }, [needs]);

    const closedAtByLead = useMemo(() => {
        const map = new Map<string, string>();
        for (const h of stageHistory) {
            const stageType = stageTypeById.get(h.toStageId);
            if (stageType !== "won" && stageType !== "lost") continue;
            const existing = map.get(h.leadId);
            if (!existing || h.changedAt > existing) map.set(h.leadId, h.changedAt);
        }
        return map;
    }, [stageHistory, stageTypeById]);

    const approvedLeads = useMemo(() => leads.filter((l) => l.reviewStatus === "approved"), [leads]);
    const pendingLeads = useMemo(() => leads.filter((l) => l.reviewStatus === "pending_review"), [leads]);
    const rejectedLeads = useMemo(() => leads.filter((l) => l.reviewStatus === "rejected"), [leads]);

    const filteredApprovedLeads = useMemo(() => {
        return approvedLeads.filter((l) => {
            if (nameFilter.trim() && !l.displayName.toLowerCase().includes(nameFilter.trim().toLowerCase())) return false;
            if (createdFrom && l.createdAt.slice(0, 10) < createdFrom) return false;
            if (createdTo && l.createdAt.slice(0, 10) > createdTo) return false;
            if (closedFrom || closedTo) {
                const closedAt = closedAtByLead.get(l.id);
                if (!closedAt) return false;
                const closedDate = closedAt.slice(0, 10);
                if (closedFrom && closedDate < closedFrom) return false;
                if (closedTo && closedDate > closedTo) return false;
            }
            return true;
        });
    }, [approvedLeads, nameFilter, createdFrom, createdTo, closedFrom, closedTo, closedAtByLead]);

    const hasActiveFilters = Boolean(nameFilter.trim() || createdFrom || createdTo || closedFrom || closedTo);

    const openNeedsByStage = useMemo(() => {
        const map = new Map<string, { stageId: string; stageName: string; items: { lead: Lead; need: LeadNeed }[] }>();
        for (const need of needs) {
            if (need.status !== "open") continue;
            const lead = leadById.get(need.leadId);
            if (!lead) continue;
            const stageName = stageNameById.get(lead.stageId) ?? "Sin etapa";
            if (!map.has(lead.stageId)) map.set(lead.stageId, { stageId: lead.stageId, stageName, items: [] });
            map.get(lead.stageId)!.items.push({ lead, need });
        }
        return Array.from(map.values());
    }, [needs, leadById, stageNameById]);

    // Últimas 8 semanas (lunes a domingo), más reciente al final — para el
    // reporte de "avance semana vs semana".
    const weeklyBuckets = useMemo(() => {
        const buckets: { key: string; label: string; start: Date; end: Date; created: number; advances: number; won: number; lost: number }[] = [];
        const thisWeekStart = startOfWeek(new Date());
        for (let i = 7; i >= 0; i--) {
            const start = new Date(thisWeekStart);
            start.setDate(start.getDate() - i * 7);
            const end = new Date(start);
            end.setDate(end.getDate() + 7);
            buckets.push({
                key: start.toISOString().slice(0, 10),
                label: start.toLocaleDateString("es-MX", { day: "2-digit", month: "short" }),
                start, end, created: 0, advances: 0, won: 0, lost: 0,
            });
        }
        for (const l of leads) {
            const created = new Date(l.createdAt);
            const bucket = buckets.find((b) => created >= b.start && created < b.end);
            if (bucket) bucket.created += 1;
        }
        for (const h of stageHistory) {
            const changed = new Date(h.changedAt);
            const bucket = buckets.find((b) => changed >= b.start && changed < b.end);
            if (!bucket) continue;
            bucket.advances += 1;
            const stageType = stageTypeById.get(h.toStageId);
            if (stageType === "won") bucket.won += 1;
            if (stageType === "lost") bucket.lost += 1;
        }
        return buckets;
    }, [leads, stageHistory, stageTypeById]);

    const weeklyChartConfig: ChartConfig = { advances: { label: "Avances de etapa", color: "var(--chart-1)" } };

    const brokerMonthRows = useMemo(() => {
        const targets = reportBrokerId ? brokers.filter((b) => b.id === reportBrokerId) : brokers;
        return targets.map((broker) => {
            const brokerLeadIds = new Set(leads.filter((l) => l.brokerProfileId === broker.id).map((l) => l.id));
            const submittedThisMonth = leads.filter((l) => brokerLeadIds.has(l.id) && l.createdAt.slice(0, 7) === reportMonth);
            const approved = submittedThisMonth.filter((l) => l.reviewStatus === "approved").length;
            const rejected = submittedThisMonth.filter((l) => l.reviewStatus === "rejected").length;
            let won = 0, lost = 0;
            for (const h of stageHistory) {
                if (!brokerLeadIds.has(h.leadId) || h.changedAt.slice(0, 7) !== reportMonth) continue;
                const stageType = stageTypeById.get(h.toStageId);
                if (stageType === "won") won += 1;
                if (stageType === "lost") lost += 1;
            }
            const hits = needs.filter((n) => brokerLeadIds.has(n.leadId) && n.status === "resolved" && (n.resolvedAt ?? "").slice(0, 7) === reportMonth).length;
            return { brokerId: broker.id, brokerName: broker.name, submitted: submittedThisMonth.length, approved, rejected, won, lost, hits };
        });
    }, [brokers, leads, stageHistory, stageTypeById, needs, reportBrokerId, reportMonth]);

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

    const handleApprove = async (lead: Lead) => {
        await dataService.updateLead(lead.id, { reviewStatus: "approved" });
        load();
    };

    const handleReject = async (lead: Lead, reason: string) => {
        await dataService.updateLead(lead.id, { reviewStatus: "rejected", rejectionReason: reason || null });
        load();
    };

    const handleAddNeed = async (leadId: string, description: string) => {
        await dataService.createLeadNeed(leadId, description);
        load();
    };

    const handleResolveNeed = async (id: string) => {
        await dataService.resolveLeadNeed(id);
        load();
    };

    const filterSummary = hasActiveFilters
        ? [
            nameFilter.trim() && `nombre contiene "${nameFilter.trim()}"`,
            (createdFrom || createdTo) && `creado ${createdFrom || "…"} → ${createdTo || "…"}`,
            (closedFrom || closedTo) && `cerrado ${closedFrom || "…"} → ${closedTo || "…"}`,
        ].filter(Boolean).join(" · ")
        : "Sin filtros aplicados";

    const boardRows = (): string[][] => filteredApprovedLeads.map((l) => [
        l.displayName,
        stageNameById.get(l.stageId) ?? "",
        l.brokerProfileId ? (brokerNameById.get(l.brokerProfileId) ?? "") : "Sin asignar",
        fmtDate(l.createdAt),
        fmtDate(closedAtByLead.get(l.id)),
    ]);

    const handleExportBoardCsv = () => downloadCsv("pipeline-ventas", ["Nombre", "Etapa", "Broker", "Creado", "Cerrado"], boardRows());
    const handleExportBoardPdf = () => generateReportTablePdf({
        title: "Pipeline de Ventas",
        subtitle: filterSummary,
        columns: [{ header: "Nombre", width: 45 }, { header: "Etapa", width: 30 }, { header: "Broker", width: 35 }, { header: "Creado", width: 25 }, { header: "Cerrado", width: 25 }],
        rows: boardRows(),
        filename: "pipeline-ventas",
    });

    const weeklyRows = (): string[][] => weeklyBuckets.map((b) => [b.label, String(b.created), String(b.advances), String(b.won), String(b.lost)]);
    const handleExportWeeklyCsv = () => downloadCsv("reporte-semanal-pipeline", ["Semana", "Creados", "Avances", "Ganados", "Perdidos"], weeklyRows());
    const handleExportWeeklyPdf = () => generateReportTablePdf({
        title: "Reporte Semanal del Pipeline",
        subtitle: "Últimas 8 semanas",
        columns: [{ header: "Semana", width: 40 }, { header: "Creados", width: 35 }, { header: "Avances", width: 35 }, { header: "Ganados", width: 35 }, { header: "Perdidos", width: 35 }],
        rows: weeklyRows(),
        filename: "reporte-semanal-pipeline",
    });

    const brokerRows = (): string[][] => brokerMonthRows.map((r) => [r.brokerName, String(r.submitted), String(r.approved), String(r.rejected), String(r.won), String(r.lost), String(r.hits)]);
    const handleExportBrokerCsv = () => downloadCsv(`reporte-brokers-${reportMonth}`, ["Broker", "Subidos", "Aprobados", "Rechazados", "Ganados", "Perdidos", "Necesidades resueltas"], brokerRows());
    const handleExportBrokerPdf = () => generateReportTablePdf({
        title: "Reporte Mensual por Broker",
        subtitle: `${reportMonth}${reportBrokerId ? ` · ${brokerNameById.get(reportBrokerId) ?? ""}` : " · Todos los brokers"}`,
        columns: [{ header: "Broker", width: 40 }, { header: "Subidos", width: 20 }, { header: "Aprobados", width: 20 }, { header: "Rechazados", width: 22 }, { header: "Ganados", width: 20 }, { header: "Perdidos", width: 20 }, { header: "Hits", width: 20 }],
        rows: brokerRows(),
        filename: `reporte-brokers-${reportMonth}`,
    });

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
                    <button onClick={() => { setNewLeadBrokerId(""); setShowNewLead(true); }} className="flex items-center gap-2 px-6 py-3 bg-primary text-white rounded-xl font-bold hover:scale-105 transition-all shadow-lg shadow-primary/20">
                        <Plus className="w-5 h-5" /> Nuevo Lead
                    </button>
                </div>
            </div>

            <div className="flex gap-2 border-b border-border">
                <button onClick={() => setTab("tablero")} className={`px-4 py-2.5 text-sm font-bold border-b-2 flex items-center gap-2 ${tab === "tablero" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>
                    <GripVertical className="w-4 h-4" /> Tablero
                </button>
                <button onClick={() => setTab("reportes")} className={`px-4 py-2.5 text-sm font-bold border-b-2 flex items-center gap-2 ${tab === "reportes" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>
                    <TrendingUp className="w-4 h-4" /> Reportes
                </button>
            </div>

            {loading && <p className="text-sm text-muted-foreground">Cargando...</p>}

            {!loading && tab === "tablero" && (
                <>
                    {boardError && <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{boardError}</div>}

                    {pendingLeads.length > 0 && (
                        <div className="space-y-3">
                            <h3 className="font-bold text-sm flex items-center gap-2"><Inbox className="w-4 h-4" /> Pendientes de validar ({pendingLeads.length})</h3>
                            <div className="grid gap-3 md:grid-cols-2">
                                {pendingLeads.map((lead) => (
                                    <PendingLeadRow
                                        key={lead.id}
                                        lead={lead}
                                        fields={fields}
                                        brokerName={lead.brokerProfileId ? (brokerNameById.get(lead.brokerProfileId) ?? null) : null}
                                        onApprove={() => handleApprove(lead)}
                                        onReject={(reason) => handleReject(lead, reason)}
                                    />
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="flex flex-wrap items-end gap-3 p-4 rounded-xl border border-border bg-secondary/10">
                        <div className="flex-1 min-w-[180px]">
                            <label className="text-xs font-bold text-muted-foreground block mb-1">Nombre</label>
                            <input value={nameFilter} onChange={(e) => setNameFilter(e.target.value)} placeholder="Buscar por nombre..." className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm outline-none" />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">Creado desde</label>
                            <input type="date" value={createdFrom} onChange={(e) => setCreatedFrom(e.target.value)} className="px-3 py-2 rounded-lg border border-border bg-background text-sm outline-none" />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">Creado hasta</label>
                            <input type="date" value={createdTo} onChange={(e) => setCreatedTo(e.target.value)} className="px-3 py-2 rounded-lg border border-border bg-background text-sm outline-none" />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">Cerrado desde</label>
                            <input type="date" value={closedFrom} onChange={(e) => setClosedFrom(e.target.value)} className="px-3 py-2 rounded-lg border border-border bg-background text-sm outline-none" />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">Cerrado hasta</label>
                            <input type="date" value={closedTo} onChange={(e) => setClosedTo(e.target.value)} className="px-3 py-2 rounded-lg border border-border bg-background text-sm outline-none" />
                        </div>
                        <div className="flex gap-2 ml-auto">
                            <button onClick={handleExportBoardCsv} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary/40"><Download className="w-3.5 h-3.5" /> CSV</button>
                            <button onClick={handleExportBoardPdf} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary/40"><FileText className="w-3.5 h-3.5" /> PDF</button>
                        </div>
                    </div>

                    {stages.length === 0 && (
                        <div className="bg-card rounded-2xl border border-border p-12 text-center">
                            <GripVertical className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-30" />
                            <p className="text-muted-foreground">Todavía no hay etapas configuradas. Crea la primera desde "Configurar pipeline".</p>
                        </div>
                    )}

                    {stages.length > 0 && (
                        <div className="flex gap-4 overflow-x-auto pb-4">
                            {stages.map((stage) => {
                                const stageLeads = filteredApprovedLeads.filter((l) => l.stageId === stage.id);
                                const color = stage.color ?? "#94a3b8";
                                const isDropTarget = dragOverStageId === stage.id;
                                return (
                                    <div
                                        key={stage.id}
                                        onDragOver={(e) => { e.preventDefault(); if (dragOverStageId !== stage.id) setDragOverStageId(stage.id); }}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            if (draggingLeadId) handleMove(draggingLeadId, stage.id);
                                            setDraggingLeadId(null);
                                            setDragOverStageId(null);
                                        }}
                                        className={`shrink-0 w-[280px] rounded-2xl p-3 space-y-3 transition-colors ${isDropTarget ? "bg-primary/5 ring-2 ring-primary/30" : "bg-secondary/10"}`}
                                    >
                                        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-full w-fit" style={{ background: `${color}1A` }}>
                                            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />
                                            <h3 className="font-bold text-xs">{stage.name}</h3>
                                            <span className="text-xs font-bold" style={{ color }}>{stageLeads.length}</span>
                                        </div>
                                        <div className="space-y-3">
                                            {stageLeads.map((lead) => (
                                                <LeadCard
                                                    key={lead.id}
                                                    lead={lead}
                                                    stages={stages}
                                                    stageColor={color}
                                                    fields={fields}
                                                    brokerName={lead.brokerProfileId ? (brokerNameById.get(lead.brokerProfileId) ?? null) : null}
                                                    openNeedsCount={(needsByLead.get(lead.id) ?? []).filter((n) => n.status === "open").length}
                                                    isDragging={draggingLeadId === lead.id}
                                                    onDragStart={() => setDraggingLeadId(lead.id)}
                                                    onDragEnd={() => { setDraggingLeadId(null); setDragOverStageId(null); }}
                                                    onMove={(stageId) => handleMove(lead.id, stageId)}
                                                    onEdit={() => { setEditLeadBrokerId(lead.brokerProfileId ?? ""); setEditingLead(lead); }}
                                                    onDelete={() => handleDeleteLead(lead.id)}
                                                    onOpenNeeds={() => setNeedsModalLead(lead)}
                                                />
                                            ))}
                                            {stageLeads.length === 0 && (
                                                <p className="text-xs text-muted-foreground italic px-1">
                                                    {isDropTarget ? "Suelta aquí para mover." : "Sin leads en esta etapa."}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    <RejectedLeadsList leads={rejectedLeads} />
                </>
            )}

            {!loading && tab === "reportes" && (
                <div className="space-y-8">
                    <StatCardGrid columns={4}>
                        <StatCard label="En pipeline" value={String(approvedLeads.length)} icon={Target} />
                        <StatCard
                            label="Pendientes de validar"
                            value={String(pendingLeads.length)}
                            icon={Inbox}
                            status={pendingLeads.length > 0 ? "warning" : "neutral"}
                            statusLabel={pendingLeads.length > 0 ? "Requiere revisión" : undefined}
                        />
                        <StatCard label="Necesidades abiertas" value={String(needs.filter((n) => n.status === "open").length)} icon={MessageSquare} />
                        <StatCard
                            label="Ganados (histórico)"
                            value={String(stageHistory.filter((h) => stageTypeById.get(h.toStageId) === "won").length)}
                            icon={TrendingUp}
                            status="good"
                            statusLabel="Convertidos a organización"
                        />
                    </StatCardGrid>

                    <div className="space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                            <h3 className="font-bold text-lg">Avance semana vs semana</h3>
                            <div className="flex gap-2">
                                <button onClick={handleExportWeeklyCsv} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary/40"><Download className="w-3.5 h-3.5" /> CSV</button>
                                <button onClick={handleExportWeeklyPdf} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary/40"><FileText className="w-3.5 h-3.5" /> PDF</button>
                            </div>
                        </div>
                        <ChartCard
                            title="Avances de etapa por semana"
                            subtitle="Últimas 8 semanas (lunes a domingo)"
                            config={weeklyChartConfig}
                            empty={weeklyBuckets.every((b) => b.advances === 0)}
                            emptyMessage="Todavía no hay movimientos de etapa en este periodo."
                        >
                            <BarChart data={weeklyBuckets}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                                <XAxis dataKey="label" className="fill-muted-foreground" fontSize={12} tickLine={false} axisLine={false} />
                                <YAxis className="fill-muted-foreground" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                                <ChartTooltip content={<ChartTooltipContent />} />
                                <Bar dataKey="advances" fill="var(--color-advances)" radius={[8, 8, 0, 0]} />
                            </BarChart>
                        </ChartCard>
                        <div className="overflow-x-auto rounded-xl border border-border">
                            <table className="w-full text-left text-sm">
                                <thead>
                                    <tr className="bg-secondary/10">
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">Semana</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Creados</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Avances</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Ganados</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Perdidos</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                    {weeklyBuckets.map((b, i) => {
                                        const prev = weeklyBuckets[i - 1];
                                        const delta = prev ? b.advances - prev.advances : null;
                                        return (
                                            <tr key={b.key}>
                                                <td className="px-4 py-2.5">{b.label}</td>
                                                <td className="px-4 py-2.5 text-right">{b.created}</td>
                                                <td className="px-4 py-2.5 text-right font-bold">
                                                    {b.advances}
                                                    {delta !== null && delta !== 0 && (
                                                        <span className={delta > 0 ? "text-success ml-1" : "text-red-600 ml-1"}>({delta > 0 ? "+" : ""}{delta})</span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-2.5 text-right text-success font-semibold">{b.won}</td>
                                                <td className="px-4 py-2.5 text-right text-red-600 font-semibold">{b.lost}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                            <h3 className="font-bold text-lg">Reporte mensual por broker</h3>
                            <div className="flex gap-2">
                                <button onClick={handleExportBrokerCsv} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary/40"><Download className="w-3.5 h-3.5" /> CSV</button>
                                <button onClick={handleExportBrokerPdf} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-bold hover:bg-secondary/40"><FileText className="w-3.5 h-3.5" /> PDF</button>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-3">
                            <select value={reportBrokerId} onChange={(e) => setReportBrokerId(e.target.value)} className="px-3 py-2 rounded-lg border border-border bg-background text-sm outline-none">
                                <option value="">Todos los brokers</option>
                                {brokers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                            <input type="month" value={reportMonth} onChange={(e) => setReportMonth(e.target.value)} className="px-3 py-2 rounded-lg border border-border bg-background text-sm outline-none" />
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-border">
                            <table className="w-full text-left text-sm">
                                <thead>
                                    <tr className="bg-secondary/10">
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">Broker</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Subidos</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Aprobados</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Rechazados</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Ganados</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Perdidos</th>
                                        <th className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground text-right">Hits</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                    {brokerMonthRows.map((r) => (
                                        <tr key={r.brokerId}>
                                            <td className="px-4 py-2.5 font-semibold">{r.brokerName}</td>
                                            <td className="px-4 py-2.5 text-right">{r.submitted}</td>
                                            <td className="px-4 py-2.5 text-right">{r.approved}</td>
                                            <td className="px-4 py-2.5 text-right">{r.rejected}</td>
                                            <td className="px-4 py-2.5 text-right text-success font-semibold">{r.won}</td>
                                            <td className="px-4 py-2.5 text-right text-red-600 font-semibold">{r.lost}</td>
                                            <td className="px-4 py-2.5 text-right font-bold">{r.hits}</td>
                                        </tr>
                                    ))}
                                    {brokerMonthRows.length === 0 && (
                                        <tr><td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">No hay brokers registrados todavía.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="space-y-3">
                        <h3 className="font-bold text-lg">Necesidades abiertas por etapa</h3>
                        {openNeedsByStage.length === 0 && <p className="text-sm text-muted-foreground">No hay necesidades abiertas.</p>}
                        {openNeedsByStage.map((group) => (
                            <div key={group.stageId} className="space-y-2">
                                <h4 className="text-sm font-bold text-muted-foreground">{group.stageName}</h4>
                                <div className="space-y-2">
                                    {group.items.map(({ lead, need }) => (
                                        <div key={need.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/10">
                                            <div>
                                                <p className="text-sm font-semibold">{lead.displayName}</p>
                                                <p className="text-xs text-muted-foreground">{need.description}</p>
                                            </div>
                                            <button onClick={() => handleResolveNeed(need.id)} className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold bg-success/10 text-success hover:bg-success/20">Marcar resuelta</button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {showNewLead && (
                <LeadFormModal
                    title="Nuevo Lead"
                    fields={fields}
                    initialValues={{}}
                    parseError={(err) => friendlyError(err, "No se pudo guardar el lead.")}
                    onClose={() => setShowNewLead(false)}
                    extraContent={
                        <div>
                            <label className="text-sm font-bold text-muted-foreground mb-2 block">Broker asignado</label>
                            <select value={newLeadBrokerId} onChange={(e) => setNewLeadBrokerId(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border-2 border-border bg-background outline-none text-sm">
                                <option value="">Sin asignar</option>
                                {brokers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                        </div>
                    }
                    onSave={async (values) => {
                        const firstStage = [...stages].sort((a, b) => a.sortOrder - b.sortOrder)[0];
                        if (!firstStage) throw new Error("Configura al menos una etapa antes de crear un lead.");
                        await dataService.createLead({ stageId: firstStage.id, customFields: values, brokerProfileId: newLeadBrokerId || null });
                        load();
                    }}
                />
            )}

            {editingLead && (
                <LeadFormModal
                    title="Editar Lead"
                    fields={fields}
                    initialValues={editingLead.customFields}
                    parseError={(err) => friendlyError(err, "No se pudo guardar el lead.")}
                    onClose={() => setEditingLead(null)}
                    extraContent={
                        <div>
                            <label className="text-sm font-bold text-muted-foreground mb-2 block">Broker asignado</label>
                            <select value={editLeadBrokerId} onChange={(e) => setEditLeadBrokerId(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border-2 border-border bg-background outline-none text-sm">
                                <option value="">Sin asignar</option>
                                {brokers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                        </div>
                    }
                    onSave={async (values) => {
                        await dataService.updateLead(editingLead.id, { customFields: values, brokerProfileId: editLeadBrokerId || null });
                        load();
                    }}
                />
            )}

            {needsModalLead && (
                <NeedsModal
                    lead={needsModalLead}
                    needs={needsByLead.get(needsModalLead.id) ?? []}
                    onClose={() => setNeedsModalLead(null)}
                    onAdd={(description) => handleAddNeed(needsModalLead.id, description)}
                    onResolve={handleResolveNeed}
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
