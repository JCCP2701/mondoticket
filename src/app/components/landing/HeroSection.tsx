import { useNavigate } from 'react-router';
import { ShieldCheck, QrCode, Smartphone, Search, ArrowRight } from 'lucide-react';

const TRUST_ITEMS = [
    { icon: QrCode, label: 'Boletos con QR antifraude' },
    { icon: ShieldCheck, label: 'Pagos protegidos con OrkestaPay' },
    { icon: Smartphone, label: 'Tu boleto, siempre en tu celular' },
];

function TicketMock() {
    return (
        <div style={{ position: 'relative', width: '100%', maxWidth: '400px' }}>
            {/* Back ticket peeking out, for depth */}
            <div style={{
                position: 'absolute', top: '-14px', right: '-14px', left: '14px',
                height: '100%', borderRadius: '18px',
                background: 'var(--mt-forest-2)', opacity: 0.55,
            }} />

            <div style={{
                position: 'relative',
                background: 'var(--mt-forest-gradient)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '18px',
                overflow: 'hidden',
                boxShadow: '0 28px 60px rgba(8,20,12,0.45)',
            }}>
                <div style={{ padding: '22px 22px 18px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
                        <span className="mt-badge mt-badge-on-dark" style={{ fontSize: '11px' }}>Boleto digital</span>
                        <span style={{
                            display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 700,
                            color: 'var(--mt-sage)',
                        }}>
                            <ShieldCheck size={13} /> Verificado
                        </span>
                    </div>

                    <h3 style={{ fontSize: '21px', fontWeight: 800, color: 'var(--mt-white)', marginBottom: '6px', fontFamily: 'Outfit, sans-serif' }}>
                        Festival Conexión MX
                    </h3>
                    <p style={{ fontSize: '13px', color: 'var(--mt-muted-on-dark)', marginBottom: '20px' }}>
                        15 de agosto · Foro Sol, CDMX
                    </p>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <div style={{
                            width: '84px', height: '84px', borderRadius: '10px', background: 'var(--mt-white)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                        }}>
                            <QrCode size={54} color="var(--mt-black)" />
                        </div>
                        <div>
                            <p style={{ fontSize: '11px', color: 'var(--mt-muted-on-dark)', marginBottom: '4px' }}>General · Fila N/A</p>
                            <p className="mt-gradient-gold-text" style={{ fontSize: '19px', fontWeight: 800, fontFamily: 'Outfit, sans-serif' }}>
                                $650 MXN
                            </p>
                        </div>
                    </div>
                </div>

                {/* Perforated edge */}
                <div style={{ position: 'relative', height: '0' }}>
                    <div style={{ position: 'absolute', left: '-10px', top: '-10px', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--mt-black)' }} />
                    <div style={{ position: 'absolute', right: '-10px', top: '-10px', width: '20px', height: '20px', borderRadius: '50%', background: 'var(--mt-black)' }} />
                    <div style={{ borderTop: '2px dashed rgba(255,255,255,0.18)', margin: '0 22px' }} />
                </div>

                <div style={{ padding: '16px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '12px', color: 'var(--mt-muted-on-dark)' }}>Acceso puerta 3</span>
                    <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--mt-green-light)' }}>Listo para escanear</span>
                </div>
            </div>
        </div>
    );
}

export default function HeroSection() {
    const navigate = useNavigate();

    const scrollToEvents = () => {
        document.getElementById('events')?.scrollIntoView({ behavior: 'smooth' });
    };

    return (
        <section style={{ background: 'var(--mt-black)', paddingTop: '148px', paddingBottom: '90px' }}>
            <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 24px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1.05fr 0.95fr', gap: '64px', alignItems: 'center' }} className="hero-grid">

                    {/* Left: Text */}
                    <div>
                        <span style={{
                            display: 'block', fontSize: '13px', fontWeight: 700, color: 'var(--mt-gold)',
                            letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '20px',
                        }}>
                            Tu próximo evento empieza aquí
                        </span>

                        <h1 style={{
                            fontSize: 'clamp(36px, 4.2vw, 56px)', fontWeight: 800, lineHeight: 1.08,
                            color: 'var(--mt-white)', marginBottom: '20px', letterSpacing: '-0.02em',
                            fontFamily: 'Outfit, sans-serif',
                        }}>
                            Encuentra tu evento y{' '}
                            <span className="mt-gradient-gold-text">compra tu boleto seguro</span>
                        </h1>

                        <p style={{
                            fontSize: '17px', lineHeight: 1.65, color: 'var(--mt-muted-on-dark)',
                            marginBottom: '32px', maxWidth: '440px',
                        }}>
                            Conciertos, teatro, deportes y más. Compra en segundos, paga con tarjeta, SPEI u
                            OXXO, y recibe un boleto con QR único e infalsificable directo en tu celular.
                        </p>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '40px', flexWrap: 'wrap' }}>
                            <button
                                id="hero-cta-events"
                                onClick={scrollToEvents}
                                className="mt-btn-primary"
                                style={{
                                    padding: '13px 26px', borderRadius: '8px',
                                    fontSize: '15px', fontWeight: 700, cursor: 'pointer',
                                    display: 'flex', alignItems: 'center', gap: '8px',
                                }}
                            >
                                <Search size={16} /> Ver eventos disponibles
                            </button>
                            <button
                                id="hero-cta-register"
                                onClick={() => navigate('/register')}
                                style={{
                                    padding: '13px 22px', borderRadius: '8px',
                                    border: '1px solid var(--mt-line-dark)', background: 'transparent',
                                    color: 'var(--mt-white)', fontSize: '15px', fontWeight: 600, cursor: 'pointer',
                                    display: 'flex', alignItems: 'center', gap: '6px', transition: 'border-color 0.15s',
                                }}
                                onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.35)'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--mt-line-dark)'; }}
                            >
                                Crear cuenta
                                <ArrowRight size={15} />
                            </button>
                        </div>

                        {/* Trust row */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
                            {TRUST_ITEMS.map((t, i) => (
                                <div key={t.label} style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                                    <t.icon size={15} color={i % 2 === 0 ? 'var(--mt-gold)' : 'var(--mt-green-light)'} />
                                    <span style={{ fontSize: '13px', color: 'var(--mt-muted-on-dark)', fontWeight: 500 }}>{t.label}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Right: Ticket mock */}
                    <div style={{ display: 'flex', justifyContent: 'center' }} className="hero-visual">
                        <TicketMock />
                    </div>
                </div>
            </div>

            <style>{`
        @media (max-width: 860px) {
          .hero-grid { grid-template-columns: 1fr !important; text-align: center; }
          .hero-visual { display: none !important; }
        }
      `}</style>
        </section>
    );
}
