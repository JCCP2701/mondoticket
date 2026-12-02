import { QrCode, ShieldCheck, Smartphone, Wallet, Search, Headset } from 'lucide-react';

const features = [
    {
        icon: <QrCode size={28} />,
        title: 'Cero boletos falsificados',
        desc: 'Cada boleto lleva un código QR único e infalsificable que se valida al momento de tu acceso.',
        accent: 'var(--mt-gold)',
    },
    {
        icon: <Wallet size={28} />,
        title: 'Tu boleto en tu wallet',
        desc: 'Guarda tus boletos en Apple Wallet o Google Wallet y entra al evento sin imprimir nada.',
        accent: 'var(--mt-gold)',
    },
    {
        icon: <ShieldCheck size={28} />,
        title: 'Pagos 100% protegidos',
        desc: 'Compra con tarjeta, SPEI u OXXO a través de OrkestaPay. Nunca guardamos tus datos financieros.',
        accent: 'var(--mt-gold)',
    },
    {
        icon: <Search size={28} />,
        title: 'Encuentra lo que te gusta',
        desc: 'Conciertos, teatro, deportes y festivales en un solo lugar, con búsqueda y filtros al instante.',
        accent: 'var(--mt-gold)',
    },
    {
        icon: <Smartphone size={28} />,
        title: 'Compra desde tu celular',
        desc: 'Elige tu lugar, paga y recibe tu boleto en menos de un minuto, sin crear complicaciones.',
        accent: 'var(--mt-gold)',
    },
    {
        icon: <Headset size={28} />,
        title: 'Soporte cuando lo necesitas',
        desc: '¿Dudas con tu compra o tu acceso? Nuestro equipo te ayuda antes, durante y después del evento.',
        accent: 'var(--mt-gold)',
    },
];

export default function ConsumerFeaturesSection() {
    return (
        <section
            id="features"
            className="mt-section-forest"
            style={{
                padding: '100px 24px',
                position: 'relative',
            }}
        >
            <div style={{ maxWidth: '1280px', margin: '0 auto', position: 'relative' }}>
                {/* Section header */}
                <div style={{ textAlign: 'center', marginBottom: '64px' }}>
                    <span className="mt-badge mt-badge-on-dark" style={{ marginBottom: '16px' }}>
                        Comprar aquí es fácil y seguro
                    </span>
                    <h2 style={{
                        fontSize: 'clamp(30px, 3.6vw, 46px)', fontWeight: 800, color: 'var(--mt-white)',
                        marginBottom: '16px', lineHeight: 1.15, letterSpacing: '-0.02em',
                    }}>
                        Boletos reales,{' '}
                        <span className="mt-gradient-gold-text">sin sorpresas</span>
                    </h2>
                    <p style={{ fontSize: '17px', color: 'var(--mt-muted-on-dark)', maxWidth: '560px', margin: '0 auto', lineHeight: 1.7 }}>
                        Cada boleto que compras en MondoTicket está respaldado por verificación antifraude y
                        pagos protegidos de principio a fin.
                    </p>
                </div>

                {/* Features grid — plain icon + text, no card chrome */}
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    columnGap: '32px',
                    rowGap: '48px',
                }} className="features-grid">
                    {features.map((f, i) => (
                        <div key={i}>
                            <div style={{ color: f.accent, marginBottom: '16px' }}>
                                {f.icon}
                            </div>
                            <h3 style={{ fontSize: '17px', fontWeight: 700, color: 'var(--mt-white)', marginBottom: '8px' }}>
                                {f.title}
                            </h3>
                            <p style={{ fontSize: '14px', color: 'var(--mt-muted-on-dark)', lineHeight: 1.65 }}>
                                {f.desc}
                            </p>
                        </div>
                    ))}
                </div>
            </div>

            <style>{`
        @media (max-width: 1024px) { .features-grid { grid-template-columns: repeat(2, 1fr) !important; } }
        @media (max-width: 640px) { .features-grid { grid-template-columns: 1fr !important; } }
      `}</style>
        </section>
    );
}
