import { useEffect, useState } from "react";
import { X, Plus, Trash2, MapPin, Calendar, Clock, Tag } from "lucide-react";
import { dataService, EventRecord, VenueRecord } from "../../services/dataService";
import { cn } from "../ui/utils";

interface TicketTypeForm {
  name: string;
  price: string;
  capacity: string;
  hasSeatMap: boolean;
}

// Agrega una función/fecha adicional a un show ya existente (el "padre").
// name/description/categoría/galería se heredan del padre — aquí solo se
// capturan fecha, hora, sede y el inventario de boletos propios de esta
// función (ver dataService.addEventFunction).
export default function AddFunctionModal({ show, onClose, onCreated }: {
  show: EventRecord; onClose: () => void; onCreated: () => void;
}) {
  const [venues, setVenues] = useState<VenueRecord[]>([]);
  const [venueMode, setVenueMode] = useState<"existing" | "new">("existing");
  const [venueId, setVenueId] = useState("");
  const [newVenueName, setNewVenueName] = useState("");
  const [newVenueAddress, setNewVenueAddress] = useState("");
  const [newVenueCity, setNewVenueCity] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [doorsTime, setDoorsTime] = useState("");
  const [generalSaleDate, setGeneralSaleDate] = useState("");
  const [ticketTypes, setTicketTypes] = useState<TicketTypeForm[]>([
    { name: "General", price: "", capacity: "", hasSeatMap: false },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dataService.getVenuesByOrganization(show.organizationId).then((vs) => {
      setVenues(vs);
      if (vs.length > 0) setVenueId(vs[0].id);
      else setVenueMode("new");
    });
  }, [show.organizationId]);

  const addTicketType = () => setTicketTypes([...ticketTypes, { name: "", price: "", capacity: "", hasSeatMap: false }]);
  const removeTicketType = (i: number) => setTicketTypes(ticketTypes.filter((_, idx) => idx !== i));
  const updateTicketType = (i: number, field: keyof Omit<TicketTypeForm, "hasSeatMap">, value: string) =>
    setTicketTypes(ticketTypes.map((t, idx) => (idx === i ? { ...t, [field]: value } : t)));
  const setTicketTypeHasSeatMap = (i: number, hasSeatMap: boolean) =>
    setTicketTypes(ticketTypes.map((t, idx) => (idx === i ? { ...t, hasSeatMap } : t)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const validTicketTypes = ticketTypes.filter((t) => t.name && t.price && t.capacity);
    const venueOk = venueMode === "existing" ? !!venueId : !!(newVenueName && newVenueAddress);
    if (!date || validTicketTypes.length === 0 || !venueOk) {
      setError("Completa la fecha, la sede y al menos un tipo de boleto.");
      return;
    }
    const totalCapacity = validTicketTypes.reduce((s, t) => s + (parseInt(t.capacity, 10) || 0), 0);
    const payableCapacity = validTicketTypes
      .filter((t) => parseFloat(t.price) > 0)
      .reduce((s, t) => s + (parseInt(t.capacity, 10) || 0), 0);
    if (totalCapacity > 0 && payableCapacity < totalCapacity * 0.6) {
      setError("Al menos el 60% del aforo total debe tener boletos con precio mayor a $0.");
      return;
    }
    setSubmitting(true);
    try {
      await dataService.addEventFunction({
        seriesParentId: show.id,
        organizationId: show.organizationId,
        venueId: venueMode === "existing" ? venueId : undefined,
        newVenue: venueMode === "new" ? { name: newVenueName, address: newVenueAddress, city: newVenueCity || undefined } : undefined,
        date,
        time: time || undefined,
        doorsTime: doorsTime || undefined,
        generalSaleDate: generalSaleDate ? new Date(generalSaleDate).toISOString() : null,
        ticketTypes: validTicketTypes.map((t) => ({
          name: t.name,
          price: parseFloat(t.price),
          capacity: parseInt(t.capacity, 10),
          hasSeatMap: t.hasSeatMap,
        })),
      });
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || "No se pudo agregar la función");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-card rounded-2xl border border-border shadow-xl p-8 max-w-lg w-full space-y-6 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center">
          <h3 className="text-xl font-bold flex items-center gap-2"><Calendar className="w-5 h-5 text-primary" /> Agregar Función</h3>
          <button onClick={onClose} className="p-2 hover:bg-secondary rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <p className="text-sm text-muted-foreground -mt-4">Nueva fecha de <strong>{show.name}</strong>, con su propio aforo y boletos.</p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-bold text-muted-foreground mb-2 flex items-center gap-2"><Calendar className="w-4 h-4" /> Fecha *</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-4 py-3 rounded-xl border-2 border-border bg-background" />
            </div>
            <div>
              <label className="text-sm font-bold text-muted-foreground mb-2 flex items-center gap-2"><Clock className="w-4 h-4" /> Hora</label>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-full px-4 py-3 rounded-xl border-2 border-border bg-background" />
            </div>
          </div>

          <div>
            <label className="text-sm font-bold text-muted-foreground mb-2 flex items-center gap-2"><Clock className="w-4 h-4" /> Hora de Puertas</label>
            <input type="time" value={doorsTime} onChange={(e) => setDoorsTime(e.target.value)} className="w-full px-4 py-3 rounded-xl border-2 border-border bg-background" />
          </div>

          <div>
            <label className="text-sm font-bold text-muted-foreground mb-2 flex items-center gap-2"><MapPin className="w-4 h-4" /> Sede</label>
            <div className="flex gap-2 mb-3">
              <button
                type="button"
                onClick={() => setVenueMode("existing")}
                disabled={venues.length === 0}
                className={cn("px-3 py-1.5 rounded-lg text-xs font-bold border-2 disabled:opacity-30", venueMode === "existing" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}
              >
                Sede existente
              </button>
              <button
                type="button"
                onClick={() => setVenueMode("new")}
                className={cn("px-3 py-1.5 rounded-lg text-xs font-bold border-2", venueMode === "new" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}
              >
                Nueva sede
              </button>
            </div>
            {venueMode === "existing" ? (
              <select value={venueId} onChange={(e) => setVenueId(e.target.value)} className="w-full px-4 py-3 rounded-xl border-2 border-border bg-background outline-none">
                {venues.map((v) => <option key={v.id} value={v.id}>{v.name}{v.city ? ` — ${v.city}` : ""}</option>)}
              </select>
            ) : (
              <div className="space-y-3">
                <input value={newVenueName} onChange={(e) => setNewVenueName(e.target.value)} placeholder="Nombre de la sede" className="w-full px-4 py-3 rounded-xl border-2 border-border bg-background outline-none" />
                <input value={newVenueAddress} onChange={(e) => setNewVenueAddress(e.target.value)} placeholder="Dirección" className="w-full px-4 py-3 rounded-xl border-2 border-border bg-background outline-none" />
                <input value={newVenueCity} onChange={(e) => setNewVenueCity(e.target.value)} placeholder="Ciudad (opcional)" className="w-full px-4 py-3 rounded-xl border-2 border-border bg-background outline-none" />
              </div>
            )}
          </div>

          <div>
            <label className="text-sm font-bold text-muted-foreground mb-2 block">Inicio de Venta General</label>
            <input type="datetime-local" value={generalSaleDate} onChange={(e) => setGeneralSaleDate(e.target.value)} className="w-full px-4 py-3 rounded-xl border-2 border-border bg-background" />
          </div>

          <div>
            <label className="text-sm font-bold text-muted-foreground mb-2 flex items-center gap-2"><Tag className="w-4 h-4" /> Tipos de Boleto de esta función</label>
            <div className="space-y-3">
              {ticketTypes.map((t, i) => (
                <div key={i} className="space-y-1">
                  <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end">
                    <input value={t.name} onChange={(e) => updateTicketType(i, "name", e.target.value)} placeholder="Nombre" className="px-3 py-2 rounded-lg border-2 border-border bg-background outline-none text-sm" />
                    <input type="number" value={t.price} onChange={(e) => updateTicketType(i, "price", e.target.value)} placeholder="Precio" className="px-3 py-2 rounded-lg border-2 border-border bg-background outline-none text-sm" />
                    <input type="number" value={t.capacity} onChange={(e) => updateTicketType(i, "capacity", e.target.value)} placeholder="Aforo" className="px-3 py-2 rounded-lg border-2 border-border bg-background outline-none text-sm" />
                    <button type="button" onClick={() => removeTicketType(i)} disabled={ticketTypes.length === 1} className="p-2 rounded-lg border-2 border-border text-muted-foreground hover:text-red-600 disabled:opacity-30">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setTicketTypeHasSeatMap(i, false)} className={cn("px-2 py-1 rounded text-[11px] font-bold border-2", !t.hasSeatMap ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>Aforo general</button>
                    <button type="button" onClick={() => setTicketTypeHasSeatMap(i, true)} className={cn("px-2 py-1 rounded text-[11px] font-bold border-2", t.hasSeatMap ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>Con asientos</button>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" onClick={addTicketType} className="mt-3 flex items-center gap-2 text-sm font-bold text-primary hover:underline">
              <Plus className="w-4 h-4" /> Agregar tipo de boleto
            </button>
          </div>

          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

          <button type="submit" disabled={submitting} className="w-full py-3 bg-primary text-white rounded-xl font-bold disabled:opacity-60">
            {submitting ? "Agregando..." : "Agregar Función"}
          </button>
        </form>
      </div>
    </div>
  );
}
