import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Calendar, MapPin, ArrowRight, Search, X, Ticket } from 'lucide-react';
import { dataService, EventSeriesSummary } from '../../services/dataService';
import Navbar from './Navbar';
import Footer from './Footer';
import './landing-theme.css';

const CARD_COLORS = ['#a6821f', '#328022', '#13120f'];
const CARD_IMAGES = [
    'https://images.unsplash.com/photo-1459749411177-042180ce673c?w=800',
    'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?w=800',
    'https://images.unsplash.com/photo-1507676184212-d03ab07a01bf?w=800',
    'https://images.unsplash.com/photo-1540575861501-7ad0582371f3?w=800',
    'https://images.unsplash.com/photo-1492691523567-6170c367314e?w=800',
    'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=800',
];

function formatDate(dateStr: string): string {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
}

function priceLabel(priceFrom: number | null): string {
    if (priceFrom === null) return 'N/A';
    return priceFrom === 0 ? 'Gratis' : `$${priceFrom.toLocaleString()} MXN`;
}

const inputStyle: React.CSSProperties = {
    padding: '12px 16px', borderRadius: '12px', border: '1px solid var(--mt-line)',
    background: 'var(--mt-white)', color: 'var(--mt-ink)', fontSize: '14px', outline: 'none',
};

export default function AllEventsPage() {
    const [events, setEvents] = useState<EventSeriesSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('all');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [onlyUpcoming, setOnlyUpcoming] = useState(true);

    useEffect(() => {
        dataService.getPublicEventSeries().then((all) => {
            setEvents(all);
            setLoading(false);
        });
    }, []);

    const categories = useMemo(() => {
        const set = new Set<string>();
        events.forEach((e) => { if (e.category) set.add(e.category); });
        return Array.from(set).sort();
    }, [events]);

    const filtered = useMemo(() => {
        return events
            .filter((e) => !onlyUpcoming || e.status === 'upcoming')
            .filter((e) => category === 'all' || e.category === category)
            // Un show con varias fechas pasa el filtro si CUALQUIERA de sus
            // funciones cae dentro del rango buscado, no solo la próxima.
            .filter((e) => !dateFrom || e.functions.some((f) => f.date >= dateFrom))
            .filter((e) => !dateTo || e.functions.some((f) => f.date <= dateTo))
            .filter((e) => !search || e.name.toLowerCase().includes(search.toLowerCase()) || e.nextVenueName.toLowerCase().includes(search.toLowerCase()))
            .sort((a, b) => (a.nextDate ?? '').localeCompare(b.nextDate ?? ''));
    }, [events, category, dateFrom, dateTo, search, onlyUpcoming]);

    const clearFilters = () => {
        setSearch(''); setCategory('all'); setDateFrom(''); setDateTo(''); setOnlyUpcoming(true);
    };

    const hasActiveFilters = search || category !== 'all' || dateFrom || dateTo || !onlyUpcoming;

    // Sin filtros activos: se explora por filas de categoría + hero (igual
    // que la home). Con filtros activos, el objetivo es "encontrar algo
    // específico", así que se vuelve un grid simple de resultados.
    const rowsByCategory = useMemo(() => {
        const map = new Map<string, EventSeriesSummary[]>();
        for (const e of filtered) {
            const cat = e.category ?? 'Más eventos';
            if (!map.has(cat)) map.set(cat, []);
            map.get(cat)!.push(e);
        }
        return Array.from(map.entries());
    }, [filtered]);
    const heroEvent = !hasActiveFilters ? (filtered[0] ?? null) : null;

    return (
        <div className="mt-section-forest" style={{ minHeight: '100vh' }}>
            <Navbar />

            <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '140px 24px 60px' }}>
                <div style={{ marginBottom: '40px' }}>
                    <h1 style={{ fontSize: '40px', fontWeight: 900, color: 'var(--mt-white)', marginBottom: '12px', letterSpacing: '-1px' }}>
                        Todos los <span className="mt-gradient-gold-text">Eventos</span>
                    </h1>
                    <p style={{ fontSize: '16px', color: 'var(--mt-muted-on-dark)' }}>
                        Explora y filtra por categoría o fecha para encontrar tu próxima experiencia.
                    </p>
                </div>

                {/* Filters */}
                <div className="mt-card" style={{
                    display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center', marginBottom: '40px',
                    padding: '20px', borderRadius: '20px',
                }}>
                    <div style={{ position: 'relative', flex: '1 1 220px' }}>
                        <Search size={16} color="var(--mt-muted)" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)' }} />
                        <input
                            placeholder="Buscar por nombre o recinto..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            style={{ ...inputStyle, width: '100%', paddingLeft: '38px' }}
                        />
                    </div>

                    <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ ...inputStyle, cursor: 'pointer' }}>
                        <option value="all">Todas las categorías</option>
                        {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <label style={{ fontSize: '12px', color: 'var(--mt-muted)' }}>Desde</label>
                        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={inputStyle} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <label style={{ fontSize: '12px', color: 'var(--mt-muted)' }}>Hasta</label>
                        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={inputStyle} />
                    </div>

                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--mt-muted)', cursor: 'pointer' }}>
                        <input type="checkbox" checked={onlyUpcoming} onChange={(e) => setOnlyUpcoming(e.target.checked)} />
                        Solo próximos
                    </label>

                    {hasActiveFilters && (
                        <button
                            onClick={clearFilters}
                            style={{
                                display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', borderRadius: '12px',
                                border: '1px solid rgba(244,63,94,0.3)', background: 'rgba(244,63,94,0.08)', color: '#f43f5e',
                                fontSize: '13px', fontWeight: 700, cursor: 'pointer',
                            }}
                        >
                            <X size={14} /> Limpiar filtros
                        </button>
                    )}
                </div>

                {loading && <p style={{ textAlign: 'center', color: 'var(--mt-muted-on-dark)' }}>Cargando eventos...</p>}

                {!loading && filtered.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '80px 20px', color: 'var(--mt-muted-on-dark)' }}>
                        <p style={{ fontSize: '16px' }}>No se encontraron eventos con estos filtros.</p>
                    </div>
                )}

                {filtered.length > 0 && hasActiveFilters && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '26px' }}>
                        {filtered.map((event, i) => {
                            const color = CARD_COLORS[i % CARD_COLORS.length];
                            const image = event.coverImageUrl || CARD_IMAGES[i % CARD_IMAGES.length];
                            return (
                                <Link
                                    key={event.id}
                                    to={`/events/${event.id}`}
                                    className="mt-card aep-card"
                                    style={{
                                        borderRadius: '20px', overflow: 'hidden',
                                        textDecoration: 'none', display: 'block',
                                    }}
                                >
                                    <div style={{ height: '180px', position: 'relative', overflow: 'hidden' }}>
                                        <img src={image} alt={event.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} className="event-image" />
                                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 40%, rgba(10,10,10,0.85) 100%)' }} />
                                        <div style={{ position: 'absolute', top: '14px', left: '14px' }}>
                                            <span style={{ padding: '5px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(10px)', color: 'white', fontSize: '10px', fontWeight: 700, border: '1px solid rgba(255,255,255,0.1)' }}>
                                                {event.category || 'Evento'}
                                            </span>
                                        </div>
                                        {event.status !== 'upcoming' && (
                                            <div style={{ position: 'absolute', top: '14px', right: '14px' }}>
                                                <span style={{ padding: '5px 12px', borderRadius: '10px', background: 'rgba(0,0,0,0.5)', color: 'white', fontSize: '10px', fontWeight: 700 }}>
                                                    {event.status === 'completed' ? 'Finalizado' : event.status === 'ongoing' ? 'En curso' : 'Cancelado'}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                    <div style={{ padding: '18px' }}>
                                        <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--mt-ink)', marginBottom: '10px' }}>{event.name}</h3>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '14px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--mt-muted)', fontSize: '13px' }}>
                                                <Calendar size={14} color={color} />
                                                {event.nextDate ? formatDate(event.nextDate) : 'Fecha por confirmar'}
                                                {event.functions.length > 1 && ` · ${event.functions.length} fechas`}
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--mt-muted)', fontSize: '13px' }}>
                                                <MapPin size={14} color={color} /> {event.nextVenueName}
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '14px', borderTop: '1px solid var(--mt-line)' }}>
                                            <p style={{ fontSize: '18px', fontWeight: 900, color: 'var(--mt-ink)' }}>{priceLabel(event.priceFrom)}</p>
                                            <ArrowRight size={18} color={color} />
                                        </div>
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                )}

                {filtered.length > 0 && !hasActiveFilters && (
                    <>
                        {heroEvent && (
                            <Link
                                to={`/events/${heroEvent.id}`}
                                style={{ position: 'relative', display: 'block', height: '400px', borderRadius: '20px', overflow: 'hidden', textDecoration: 'none', marginBottom: '44px' }}
                            >
                                <img
                                    src={heroEvent.coverImageUrl || CARD_IMAGES[0]}
                                    alt={heroEvent.name}
                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                />
                                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg, rgba(10,10,10,0.9) 10%, rgba(10,10,10,0.25) 55%, transparent 100%)' }} />
                                <div style={{ position: 'absolute', left: '32px', right: '32px', bottom: '32px', maxWidth: '600px' }}>
                                    {heroEvent.category && (
                                        <span className="mt-badge mt-badge-on-dark" style={{ marginBottom: '12px', display: 'inline-flex' }}>{heroEvent.category}</span>
                                    )}
                                    <h2 style={{ fontSize: 'clamp(24px, 3vw, 34px)', fontWeight: 900, color: 'var(--mt-white)', margin: '8px 0 10px', lineHeight: 1.15 }}>
                                        {heroEvent.name}
                                    </h2>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '13px', color: 'rgba(255,255,255,0.8)', marginBottom: '18px' }}>
                                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><Calendar size={14} /> {heroEvent.nextDate ? formatDate(heroEvent.nextDate) : 'Fecha por confirmar'}</span>
                                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><MapPin size={14} /> {heroEvent.nextVenueName}</span>
                                    </div>
                                    <span className="mt-btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '12px 24px', borderRadius: '8px', fontWeight: 700, fontSize: '14px' }}>
                                        <Ticket size={16} /> Desde {priceLabel(heroEvent.priceFrom)}
                                    </span>
                                </div>
                            </Link>
                        )}

                        {rowsByCategory.map(([cat, items], rowIndex) => (
                            <div key={cat} style={{ marginBottom: '40px' }}>
                                <h3 style={{ fontSize: '19px', fontWeight: 800, color: 'var(--mt-white)', marginBottom: '18px', textTransform: 'capitalize' }}>{cat}</h3>
                                <div className="aep-row-scroll">
                                    {items.map((event) => {
                                        const image = event.coverImageUrl || CARD_IMAGES[rowIndex % CARD_IMAGES.length];
                                        return (
                                            <Link key={event.id} to={`/events/${event.id}`} className="mt-card aep-card aep-row-card" style={{ textDecoration: 'none', borderRadius: '14px', overflow: 'hidden' }}>
                                                <div style={{ height: '160px', position: 'relative', overflow: 'hidden' }}>
                                                    <img src={image} alt={event.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} className="event-image" />
                                                    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 45%, rgba(10,10,10,0.8) 100%)' }} />
                                                    {event.status !== 'upcoming' && (
                                                        <span style={{ position: 'absolute', top: '10px', right: '10px', padding: '4px 9px', borderRadius: '6px', background: 'rgba(0,0,0,0.6)', color: 'white', fontSize: '10px', fontWeight: 800 }}>
                                                            {event.status === 'completed' ? 'Finalizado' : event.status === 'ongoing' ? 'En curso' : 'Cancelado'}
                                                        </span>
                                                    )}
                                                </div>
                                                <div style={{ padding: '14px 16px' }}>
                                                    <h4 style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--mt-ink)', marginBottom: '8px', lineHeight: 1.3 }}>{event.name}</h4>
                                                    <div style={{ fontSize: '12px', color: 'var(--mt-muted)', marginBottom: '6px' }}>
                                                        {event.nextDate ? formatDate(event.nextDate) : 'Fecha por confirmar'}
                                                        {event.functions.length > 1 && ` · ${event.functions.length} fechas`}
                                                    </div>
                                                    <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--mt-ink)' }}>{priceLabel(event.priceFrom)}</div>
                                                </div>
                                            </Link>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </>
                )}
            </main>

            <Footer />

            <style>{`
                .aep-card:hover .event-image { transform: scale(1.08); transition: transform 0.5s ease; }
                .aep-row-scroll { display: flex; gap: 20px; overflow-x: auto; padding: 4px 4px 10px; }
                .aep-row-card { flex: 0 0 240px; width: 240px; }
                @media (max-width: 768px) {
                    .aep-row-card { flex-basis: 200px; width: 200px; }
                }
            `}</style>
        </div>
    );
}
