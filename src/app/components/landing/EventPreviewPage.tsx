import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Calendar, Clock, MapPin, Ticket } from 'lucide-react';
import { dataService, EventSeriesDetail, EventFunctionSummary } from '../../services/dataService';
import Navbar from './Navbar';
import Footer from './Footer';
import { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext } from '../ui/carousel';
import './landing-theme.css';

const FALLBACK_IMAGES = [
    'https://images.unsplash.com/photo-1459749411177-042180ce673c?w=1200',
    'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?w=1200',
    'https://images.unsplash.com/photo-1507676184212-d03ab07a01bf?w=1200',
];

function formatDate(dateStr: string): string {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString('es-MX', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

function formatTime(timeStr: string): string {
    const [h, m] = timeStr.split(':');
    const hour = Number(h);
    const period = hour >= 12 ? 'pm' : 'am';
    const hour12 = ((hour + 11) % 12) + 1;
    return `${hour12}:${m} ${period}`;
}

function priceLabel(priceFrom: number | null): string {
    if (priceFrom === null) return 'N/A';
    return priceFrom === 0 ? 'Gratis' : `$${priceFrom.toLocaleString()} MXN`;
}

function functionBadge(fn: EventFunctionSummary): { label: string; color: string } | null {
    if (fn.soldOut) return { label: 'Agotado', color: '#a6821f' };
    if (fn.status === 'cancelled') return { label: 'Cancelado', color: '#8a8580' };
    if (fn.status === 'completed') return { label: 'Finalizado', color: '#8a8580' };
    if (fn.status === 'ongoing') return { label: 'En curso', color: '#328022' };
    return null;
}

export default function EventPreviewPage() {
    const { eventId } = useParams<{ eventId: string }>();
    const navigate = useNavigate();
    const [series, setSeries] = useState<EventSeriesDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [selectedFunctionId, setSelectedFunctionId] = useState<string | null>(null);

    useEffect(() => {
        if (!eventId) return;
        setLoading(true);
        dataService.getEventSeriesDetail(eventId).then((detail) => {
            setSeries(detail);
            if (detail) {
                const sorted = detail.functions.slice().sort((a, b) => a.date.localeCompare(b.date));
                const bestPick = sorted.find((f) => f.status === 'upcoming' && !f.ticketTypes.every((t) => t.sold >= t.capacity && t.capacity > 0))
                    ?? sorted.find((f) => f.status === 'upcoming')
                    ?? sorted[0]
                    ?? null;
                setSelectedFunctionId(bestPick?.id ?? null);
            }
            setLoading(false);
        });
    }, [eventId]);

    if (loading) {
        return (
            <div style={{ minHeight: '100vh', background: 'var(--mt-offwhite)' }}>
                <Navbar />
                <main style={{ maxWidth: '1000px', margin: '0 auto', padding: '160px 24px 60px', textAlign: 'center' }}>
                    <p style={{ color: 'var(--mt-muted)' }}>Cargando evento...</p>
                </main>
                <Footer />
            </div>
        );
    }

    if (!series) {
        return (
            <div style={{ minHeight: '100vh', background: 'var(--mt-offwhite)' }}>
                <Navbar />
                <main style={{ maxWidth: '1000px', margin: '0 auto', padding: '160px 24px 60px', textAlign: 'center' }}>
                    <h1 style={{ fontSize: '28px', fontWeight: 800, color: 'var(--mt-ink)', marginBottom: '12px' }}>No encontramos este evento</h1>
                    <p style={{ color: 'var(--mt-muted)', marginBottom: '24px' }}>Puede que ya no esté disponible o el enlace sea incorrecto.</p>
                    <Link to="/events" style={{ color: 'var(--mt-ink)', fontWeight: 700 }}>Ver todos los eventos</Link>
                </main>
                <Footer />
            </div>
        );
    }

    const functions = series.functions.slice().sort((a, b) => a.date.localeCompare(b.date));
    const summaries: EventFunctionSummary[] = functions.map((f) => {
        const prices = f.ticketTypes.map((t) => t.price);
        const soldOut = f.ticketTypes.length > 0 && f.ticketTypes.every((t) => t.sold >= t.capacity);
        return {
            id: f.id,
            date: f.date,
            eventTime: f.eventTime,
            status: f.status,
            venueName: f.venueName,
            priceFrom: prices.length > 0 ? Math.min(...prices) : null,
            soldOut,
        };
    });
    const selected = summaries.find((f) => f.id === selectedFunctionId) ?? null;
    const canBuy = !!selected && !selected.soldOut && selected.status === 'upcoming';
    const images = series.images.length > 0 ? series.images.map((i) => i.url) : FALLBACK_IMAGES;

    return (
        <div style={{ minHeight: '100vh', background: 'var(--mt-offwhite)' }}>
            <Navbar />

            <main style={{ maxWidth: '1120px', margin: '0 auto', padding: '140px 24px 80px' }}>
                <div style={{ marginBottom: '40px', padding: '0 48px' }}>
                    <Carousel opts={{ loop: true }}>
                        <CarouselContent>
                            {images.map((url, i) => (
                                <CarouselItem key={i}>
                                    <div style={{ height: '340px', borderRadius: '20px', overflow: 'hidden' }}>
                                        <img src={url} alt={`${series.name} — foto ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    </div>
                                </CarouselItem>
                            ))}
                        </CarouselContent>
                        {images.length > 1 && (
                            <>
                                <CarouselPrevious className="left-2" />
                                <CarouselNext className="right-2" />
                            </>
                        )}
                    </Carousel>
                </div>

                <div className="event-preview-grid" style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: '48px', alignItems: 'start' }}>
                    <div>
                        {series.category && (
                            <span className="mt-badge" style={{ marginBottom: '14px' }}>{series.category}</span>
                        )}
                        <h1 style={{ fontSize: 'clamp(26px, 2.8vw, 36px)', fontWeight: 900, color: 'var(--mt-ink)', margin: '12px 0 16px', letterSpacing: '-0.02em' }}>
                            {series.name}
                        </h1>
                        {series.description && (
                            <p style={{ fontSize: '16px', lineHeight: 1.7, color: 'var(--mt-muted)' }}>
                                {series.description}
                            </p>
                        )}
                    </div>

                    <div style={{ position: 'sticky', top: '110px' }}>
                        <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--mt-ink)', marginBottom: '16px' }}>
                            {summaries.length > 1 ? 'Elige una fecha' : 'Fecha del evento'}
                        </h2>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
                            {summaries.map((fn) => {
                                const badge = functionBadge(fn);
                                const isSelected = fn.id === selectedFunctionId;
                                const unavailable = fn.soldOut || fn.status !== 'upcoming';
                                return (
                                    <button
                                        key={fn.id}
                                        onClick={() => setSelectedFunctionId(fn.id)}
                                        className="mt-card"
                                        style={{
                                            display: 'flex', flexDirection: 'column', gap: '10px',
                                            padding: '16px 18px', borderRadius: '14px', textAlign: 'left', cursor: 'pointer',
                                            border: isSelected ? '2px solid var(--mt-ink)' : '1px solid var(--mt-line)',
                                            opacity: unavailable ? 0.55 : 1,
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: 'var(--mt-ink)', textTransform: 'capitalize', fontSize: '14px' }}>
                                                <Calendar size={15} /> {formatDate(fn.date)}
                                            </div>
                                            <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--mt-ink)', whiteSpace: 'nowrap' }}>{priceLabel(fn.priceFrom)}</span>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '12px', fontSize: '12.5px', color: 'var(--mt-muted)' }}>
                                            {fn.eventTime && (
                                                <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Clock size={13} /> {formatTime(fn.eventTime)}</span>
                                            )}
                                            <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><MapPin size={13} /> {fn.venueName}</span>
                                            {badge && (
                                                <span style={{ padding: '2px 8px', borderRadius: '6px', background: badge.color, color: 'white', fontSize: '10px', fontWeight: 800 }}>
                                                    {badge.label}
                                                </span>
                                            )}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        <button
                            onClick={() => selected && navigate(`/checkout/${selected.id}`)}
                            disabled={!canBuy}
                            style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', width: '100%',
                                padding: '16px 24px', borderRadius: '10px', border: 'none',
                                background: canBuy ? 'var(--mt-ink)' : 'var(--mt-line)',
                                color: canBuy ? 'var(--mt-gold)' : 'var(--mt-muted)',
                                fontSize: '16px', fontWeight: 800, cursor: canBuy ? 'pointer' : 'not-allowed',
                            }}
                        >
                            <Ticket size={18} /> {canBuy ? 'Comprar boletos' : 'No disponible'}
                        </button>
                    </div>
                </div>
            </main>

            <Footer />

            <style>{`
                @media (max-width: 860px) {
                    .event-preview-grid { grid-template-columns: 1fr !important; }
                    .event-preview-grid > div:last-child { position: static !important; }
                }
            `}</style>
        </div>
    );
}
