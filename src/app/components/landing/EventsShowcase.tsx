import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Calendar, MapPin, Ticket } from 'lucide-react';
import { dataService, EventSeriesSummary } from '../../services/dataService';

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

export default function EventsShowcase() {
    const [events, setEvents] = useState<EventSeriesSummary[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        dataService.getPublicEventSeries().then((all) => {
            const upcoming = all
                .filter((e) => e.status === 'upcoming')
                .sort((a, b) => (a.nextDate ?? '').localeCompare(b.nextDate ?? ''));
            setEvents(upcoming);
            setLoading(false);
        });
    }, []);

    const rowsByCategory = useMemo(() => {
        const map = new Map<string, EventSeriesSummary[]>();
        for (const e of events) {
            const cat = e.category ?? 'Más eventos';
            if (!map.has(cat)) map.set(cat, []);
            map.get(cat)!.push(e);
        }
        return Array.from(map.entries());
    }, [events]);

    const heroEvent = events[0] ?? null;

    return (
        <section id="events" style={{ padding: '100px 0', position: 'relative', background: 'var(--mt-offwhite)' }}>
            <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 24px' }}>

                {/* Section Header */}
                <div style={{ marginBottom: '52px', textAlign: 'center' }}>
                    <span className="mt-badge" style={{ marginBottom: '16px' }}>
                        Próximos eventos
                    </span>
                    <h2 style={{ fontSize: 'clamp(30px, 3.6vw, 44px)', fontWeight: 800, color: 'var(--mt-ink)', marginBottom: '16px', letterSpacing: '-0.02em' }}>
                        Vive experiencias <span className="mt-gradient-gold-text">inolvidables</span>
                    </h2>
                    <p style={{ fontSize: '17px', color: 'var(--mt-muted)', maxWidth: '560px', margin: '0 auto' }}>
                        Estos eventos ya se están vendiendo en tiempo real dentro de MondoTicket. Asegura tu boleto en segundos, antes de que se agoten.
                    </p>
                </div>

                {loading && (
                    <p style={{ textAlign: 'center', color: 'var(--mt-muted)' }}>Cargando eventos...</p>
                )}

                {!loading && events.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--mt-muted)' }}>
                        <p style={{ fontSize: '16px' }}>Estamos preparando los próximos eventos en venta. Vuelve muy pronto.</p>
                    </div>
                )}
            </div>

            {heroEvent && (
                <div style={{ maxWidth: '1200px', margin: '0 auto 48px', padding: '0 24px' }}>
                    <Link
                        to={`/events/${heroEvent.id}`}
                        style={{ position: 'relative', display: 'block', height: '440px', borderRadius: '20px', overflow: 'hidden', textDecoration: 'none' }}
                    >
                        <img
                            src={heroEvent.coverImageUrl || CARD_IMAGES[0]}
                            alt={heroEvent.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg, rgba(10,10,10,0.9) 10%, rgba(10,10,10,0.25) 55%, transparent 100%)' }} />
                        <div style={{ position: 'absolute', left: '36px', right: '36px', bottom: '36px', maxWidth: '620px' }}>
                            {heroEvent.category && (
                                <span className="mt-badge mt-badge-on-dark" style={{ marginBottom: '14px', display: 'inline-flex' }}>{heroEvent.category}</span>
                            )}
                            <h3 style={{ fontSize: 'clamp(26px, 3.2vw, 38px)', fontWeight: 900, color: 'var(--mt-white)', margin: '10px 0 12px', lineHeight: 1.15 }}>
                                {heroEvent.name}
                            </h3>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '14px', color: 'rgba(255,255,255,0.8)', marginBottom: '20px' }}>
                                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><Calendar size={15} /> {heroEvent.nextDate ? formatDate(heroEvent.nextDate) : 'Fecha por confirmar'}</span>
                                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><MapPin size={15} /> {heroEvent.nextVenueName}</span>
                            </div>
                            <span
                                className="mt-btn-primary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '13px 26px', borderRadius: '8px', fontWeight: 700, fontSize: '14px' }}
                            >
                                <Ticket size={16} /> Desde {priceLabel(heroEvent.priceFrom)}
                            </span>
                        </div>
                    </Link>
                </div>
            )}

            <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 24px' }}>
                {rowsByCategory.map(([category, items], rowIndex) => (
                    <div key={category} style={{ marginBottom: '40px' }}>
                        <h3 style={{ fontSize: '19px', fontWeight: 800, color: 'var(--mt-ink)', marginBottom: '18px', textTransform: 'capitalize' }}>
                            {category}
                        </h3>
                        <div className="es-row-scroll">
                            {items.map((event) => {
                                const image = event.coverImageUrl || CARD_IMAGES[rowIndex % CARD_IMAGES.length];
                                return (
                                    <Link key={event.id} to={`/events/${event.id}`} className="mt-card es-row-card" style={{ textDecoration: 'none', borderRadius: '14px', overflow: 'hidden' }}>
                                        <div style={{ height: '160px', position: 'relative', overflow: 'hidden' }}>
                                            <img src={image} alt={event.name} style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.5s ease' }} className="event-image" />
                                            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 45%, rgba(10,10,10,0.8) 100%)' }} />
                                            {event.soldRatio >= 0.85 && (
                                                <span style={{ position: 'absolute', top: '10px', right: '10px', padding: '4px 9px', borderRadius: '6px', background: 'var(--mt-gold-dark)', color: 'white', fontSize: '10px', fontWeight: 800 }}>
                                                    Agotándose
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

                <div style={{ marginTop: '32px', textAlign: 'center' }}>
                    <Link
                        to="/events"
                        style={{
                            display: 'inline-block', background: 'none', border: '1px solid var(--mt-line)', color: 'var(--mt-ink)',
                            padding: '13px 28px', borderRadius: '8px', fontSize: '15px', fontWeight: 600, cursor: 'pointer',
                            transition: 'all 0.3s', textDecoration: 'none',
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--mt-black)'; e.currentTarget.style.color = 'var(--mt-gold)'; e.currentTarget.style.borderColor = 'var(--mt-black)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--mt-ink)'; e.currentTarget.style.borderColor = 'var(--mt-line)'; }}
                    >
                        Ver Todos los Eventos
                    </Link>
                </div>
            </div>

            <style>{`
        .es-row-scroll { display: flex; gap: 20px; overflow-x: auto; padding: 4px 4px 10px; }
        .es-row-card { flex: 0 0 240px; width: 240px; }
        .es-row-card:hover .event-image { transform: scale(1.08); }
        @media (max-width: 768px) {
          .es-row-card { flex-basis: 200px; width: 200px; }
        }
      `}</style>
        </section>
    );
}
