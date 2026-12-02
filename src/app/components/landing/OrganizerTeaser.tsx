import { Link } from 'react-router';
import { Building2, ArrowRight } from 'lucide-react';

export default function OrganizerTeaser() {
    return (
        <section style={{ background: 'var(--mt-black)', padding: '28px 24px' }}>
            <Link
                to="/organizadores"
                className="org-teaser-row"
                style={{
                    maxWidth: '1200px', margin: '0 auto', display: 'flex', alignItems: 'center',
                    justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap',
                    textDecoration: 'none', padding: '18px 24px', borderRadius: '12px',
                    border: '1px solid var(--mt-line-dark)', transition: 'border-color 0.2s, background 0.2s',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <div style={{
                        width: '38px', height: '38px', borderRadius: '9px', background: 'var(--mt-forest)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    }}>
                        <Building2 size={18} color="var(--mt-sage)" />
                    </div>
                    <p style={{ fontSize: '14.5px', color: 'var(--mt-muted-on-dark)' }}>
                        <span style={{ color: 'var(--mt-white)', fontWeight: 700 }}>¿Organizas un evento? </span>
                        Vende tus boletos con MondoTicket.
                    </p>
                </div>
                <span style={{
                    display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', fontWeight: 700,
                    color: 'var(--mt-gold-light)', flexShrink: 0,
                }}>
                    Conoce el servicio para organizadores <ArrowRight size={15} />
                </span>
            </Link>

            <style>{`
        .org-teaser-row:hover { border-color: var(--mt-gold-border); background: rgba(212,175,55,0.04); }
      `}</style>
        </section>
    );
}
