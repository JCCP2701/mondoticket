import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Command } from 'cmdk';
import { Search, X, Sparkles, Calendar, MapPin, Ticket } from 'lucide-react';
import { dataService, EventSeriesSummary, MyTicketRecord } from '../../services/dataService';
import { useAuth } from '../../context/AuthContext';
import './landing-theme.css';

function formatDate(dateStr: string): string {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
}

function priceLabel(priceFrom: number | null): string {
    if (priceFrom === null) return 'N/A';
    return priceFrom === 0 ? 'Gratis' : `$${priceFrom.toLocaleString()} MXN`;
}

export default function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [query, setQuery] = useState('');
    const [loaded, setLoaded] = useState(false);
    const [series, setSeries] = useState<EventSeriesSummary[]>([]);
    const [myTickets, setMyTickets] = useState<MyTicketRecord[]>([]);
    const [saleStatus, setSaleStatus] = useState<Map<string, { isPreventa: boolean; onSale: boolean }>>(new Map());

    // Carga perezosa: solo la primera vez que se abre, no en cada montaje
    // del Navbar (que se re-monta por cada página pública).
    useEffect(() => {
        if (!open || loaded) return;
        setLoaded(true);
        dataService.getPublicEventSeries().then((all) => {
            setSeries(all);
            const allFunctionIds = all.flatMap((s) => s.functions.map((f) => f.id));
            dataService.getSaleStatus(allFunctionIds).then(setSaleStatus).catch(() => {});
        });
        if (user?.role === 'user') {
            dataService.getTicketsForOwner().then(setMyTickets).catch(() => {});
        }
    }, [open, loaded, user]);

    useEffect(() => {
        if (!open) return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open, onClose]);

    useEffect(() => {
        if (!open) setQuery('');
    }, [open]);

    const purchasedCategories = useMemo(
        () => new Set(myTickets.map((t) => t.eventCategory).filter((c): c is string => !!c)),
        [myTickets]
    );
    const purchasedEventIds = useMemo(() => new Set(myTickets.map((t) => t.eventId)), [myTickets]);

    const upcomingAll = useMemo(
        () => series
            .filter((s) => s.status === 'upcoming')
            .sort((a, b) => (a.nextDate ?? '').localeCompare(b.nextDate ?? '')),
        [series]
    );

    const recommended = useMemo(() => {
        if (purchasedCategories.size === 0) return [];
        return upcomingAll.filter((s) =>
            s.category && purchasedCategories.has(s.category) && !s.functions.some((f) => purchasedEventIds.has(f.id))
        );
    }, [upcomingAll, purchasedCategories, purchasedEventIds]);

    // Una fila por categoría presente entre los próximos eventos.
    const rowsByCategory = useMemo(() => {
        const map = new Map<string, EventSeriesSummary[]>();
        for (const s of upcomingAll) {
            const cat = s.category ?? 'Más eventos';
            if (!map.has(cat)) map.set(cat, []);
            map.get(cat)!.push(s);
        }
        return Array.from(map.entries());
    }, [upcomingAll]);

    const heroEvent = recommended[0] ?? upcomingAll[0] ?? null;

    if (!open) return null;

    const showingQuery = query.trim().length > 0;

    function goTo(id: string) {
        onClose();
        navigate(`/events/${id}`);
    }

    function Badges({ s, status }: { s: EventSeriesSummary; status?: { isPreventa: boolean; onSale: boolean } }) {
        return (
            <>
                {status?.isPreventa && (
                    <span style={{ padding: '3px 8px', borderRadius: '5px', background: 'var(--mt-gold)', color: 'var(--mt-black)', fontSize: '10px', fontWeight: 800, textTransform: 'uppercase' }}>
                        Preventa
                    </span>
                )}
                {s.soldRatio >= 0.85 && (
                    <span style={{ padding: '3px 8px', borderRadius: '5px', background: 'var(--mt-green)', color: 'white', fontSize: '10px', fontWeight: 800 }}>
                        Agotándose
                    </span>
                )}
            </>
        );
    }

    function renderRowCard(s: EventSeriesSummary) {
        const nextFn = s.functions.find((f) => f.date === s.nextDate) ?? s.functions[0];
        const status = nextFn ? saleStatus.get(nextFn.id) : undefined;
        return (
            <Command.Item key={s.id} value={`${s.name} ${s.category ?? ''} ${s.nextVenueName}`} onSelect={() => goTo(s.id)} className="row-card">
                <div style={{ position: 'relative', height: '120px', borderRadius: '10px', overflow: 'hidden', marginBottom: '8px' }}>
                    {s.coverImageUrl ? (
                        <img src={s.coverImageUrl} alt={s.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                        <div style={{ width: '100%', height: '100%', background: 'var(--mt-charcoal-2)' }} />
                    )}
                    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 50%, rgba(0,0,0,0.78) 100%)' }} />
                    <div style={{ position: 'absolute', top: '8px', left: '8px', display: 'flex', gap: '6px' }}>
                        <Badges s={s} status={status} />
                    </div>
                </div>
                <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--mt-white)', marginBottom: '4px', lineHeight: 1.3 }}>{s.name}</div>
                <div style={{ fontSize: '11.5px', color: 'var(--mt-muted-on-dark)' }}>{s.nextDate ? formatDate(s.nextDate) : '—'} · {priceLabel(s.priceFrom)}</div>
            </Command.Item>
        );
    }

    function renderGridCard(s: EventSeriesSummary) {
        const nextFn = s.functions.find((f) => f.date === s.nextDate) ?? s.functions[0];
        const status = nextFn ? saleStatus.get(nextFn.id) : undefined;
        return (
            <Command.Item key={s.id} value={`${s.name} ${s.category ?? ''} ${s.nextVenueName}`} onSelect={() => goTo(s.id)} className="search-card">
                <div style={{ position: 'relative', height: '140px', borderRadius: '10px', overflow: 'hidden', marginBottom: '10px' }}>
                    {s.coverImageUrl ? (
                        <img src={s.coverImageUrl} alt={s.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                        <div style={{ width: '100%', height: '100%', background: 'var(--mt-charcoal-2)' }} />
                    )}
                    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 50%, rgba(0,0,0,0.78) 100%)' }} />
                    <div style={{ position: 'absolute', top: '8px', left: '8px', display: 'flex', gap: '6px' }}>
                        <Badges s={s} status={status} />
                    </div>
                </div>
                <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--mt-white)', marginBottom: '4px', lineHeight: 1.3 }}>{s.name}</div>
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px', fontSize: '12px', color: 'var(--mt-muted-on-dark)' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Calendar size={12} /> {s.nextDate ? formatDate(s.nextDate) : '—'}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><MapPin size={12} /> {s.nextVenueName}</span>
                </div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--mt-gold-light)', marginTop: '6px' }}>{priceLabel(s.priceFrom)}</div>
            </Command.Item>
        );
    }

    return (
        <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--mt-black)', display: 'flex', flexDirection: 'column' }}>
            <Command label="Buscar eventos" style={{ display: 'flex', flexDirection: 'column', height: '100%' }} shouldFilter={false}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '18px', padding: '22px 28px', borderBottom: '1px solid var(--mt-line-dark)', flexShrink: 0 }}>
                    <Search size={24} color="var(--mt-muted-on-dark)" style={{ flexShrink: 0 }} />
                    <Command.Input
                        autoFocus
                        value={query}
                        onValueChange={setQuery}
                        placeholder="Busca eventos, categorías o recintos..."
                        style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: 'var(--mt-white)', fontSize: '26px', fontWeight: 600, minWidth: 0 }}
                    />
                    <button
                        onClick={onClose}
                        style={{ background: 'none', border: 'none', color: 'var(--mt-white)', cursor: 'pointer', padding: '8px', display: 'flex', flexShrink: 0 }}
                        aria-label="Cerrar buscador"
                    >
                        <X size={26} />
                    </button>
                </div>

                <Command.List style={{ flex: 1, overflowY: 'auto' }}>
                    <Command.Empty style={{ textAlign: 'center', padding: '80px 0', color: 'var(--mt-muted-on-dark)', fontSize: '15px' }}>
                        No encontramos eventos con esa búsqueda.
                    </Command.Empty>

                    {!showingQuery && heroEvent && (
                        <div
                            onClick={() => goTo(heroEvent.id)}
                            style={{ position: 'relative', height: '42vh', minHeight: '280px', cursor: 'pointer', marginBottom: '8px' }}
                        >
                            {heroEvent.coverImageUrl && (
                                <img src={heroEvent.coverImageUrl} alt={heroEvent.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            )}
                            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg, var(--mt-black) 8%, rgba(10,10,10,0.35) 55%, transparent 100%)' }} />
                            <div style={{ position: 'absolute', left: '28px', right: '28px', bottom: '28px', maxWidth: '640px' }}>
                                {recommended[0]?.id === heroEvent.id && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--mt-gold-light)', fontSize: '12px', fontWeight: 700, marginBottom: '10px' }}>
                                        <Sparkles size={13} /> PENSAMOS QUE PODRÍA ENCANTARTE
                                    </div>
                                )}
                                <h2 style={{ fontSize: 'clamp(24px, 3.4vw, 38px)', fontWeight: 900, color: 'var(--mt-white)', margin: '0 0 10px' }}>{heroEvent.name}</h2>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '13px', color: 'var(--mt-muted-on-dark)', marginBottom: '16px' }}>
                                    {heroEvent.category && <span style={{ textTransform: 'capitalize' }}>{heroEvent.category}</span>}
                                    {heroEvent.nextDate && <span>{formatDate(heroEvent.nextDate)}</span>}
                                    <span>{priceLabel(heroEvent.priceFrom)}</span>
                                </div>
                                <button
                                    onClick={(e) => { e.stopPropagation(); goTo(heroEvent.id); }}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '12px 22px', borderRadius: '8px', border: 'none', background: 'var(--mt-white)', color: 'var(--mt-black)', fontWeight: 800, fontSize: '14px', cursor: 'pointer' }}
                                >
                                    <Ticket size={16} /> Ver evento
                                </button>
                            </div>
                        </div>
                    )}

                    <div style={{ maxWidth: '1400px', margin: '0 auto', padding: showingQuery ? '28px 28px 60px' : '8px 28px 60px' }}>
                        {!showingQuery && recommended.length > 0 && (
                            <Command.Group
                                heading={
                                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <Sparkles size={13} /> Basado en lo que ya compraste
                                    </span>
                                }
                                className="search-group"
                            >
                                <div className="row-scroll">{recommended.map(renderRowCard)}</div>
                            </Command.Group>
                        )}

                        {!showingQuery && rowsByCategory.map(([category, items]) => (
                            <Command.Group key={category} heading={category} className="search-group">
                                <div className="row-scroll">{items.map(renderRowCard)}</div>
                            </Command.Group>
                        ))}

                        {showingQuery && (
                            <div className="search-grid">
                                {series
                                    .filter((s) => {
                                        const haystack = `${s.name} ${s.category ?? ''} ${s.nextVenueName}`.toLowerCase();
                                        return query.toLowerCase().split(' ').every((w) => haystack.includes(w));
                                    })
                                    .map(renderGridCard)}
                            </div>
                        )}
                    </div>
                </Command.List>
            </Command>

            <style>{`
                .search-group [cmdk-group-heading] { color: var(--mt-white); font-size: 16px; font-weight: 800; margin: 0 0 14px; text-transform: capitalize; }
                .search-group + .search-group { margin-top: 32px; }
                .row-scroll { display: flex; gap: 14px; overflow-x: auto; padding-bottom: 6px; scroll-snap-type: x proximity; }
                .row-scroll::-webkit-scrollbar { height: 6px; }
                .row-scroll::-webkit-scrollbar-thumb { background: var(--mt-line-dark); border-radius: 3px; }
                .row-card { flex: 0 0 200px; width: 200px; cursor: pointer; outline: none; scroll-snap-align: start; transition: transform .2s ease; border-radius: 10px; }
                .row-card:hover, .row-card[data-selected='true'] { transform: scale(1.04); }
                .search-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 20px; }
                .search-card { cursor: pointer; border-radius: 12px; padding: 10px; border: 1px solid transparent; outline: none; }
                .search-card[data-selected='true'] { background: rgba(255,255,255,0.05); border-color: var(--mt-gold-border); }
                @media (max-width: 640px) {
                    .search-grid { grid-template-columns: repeat(2, 1fr); }
                    .row-card { flex-basis: 150px; width: 150px; }
                }
            `}</style>
        </div>
    );
}
