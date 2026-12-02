import './landing-theme.css';
import Navbar from './Navbar';
import OrganizerHero from './OrganizerHero';
import TrustedBy from './TrustedBy';
import FeaturesSection from './FeaturesSection';
import StatsSection from './StatsSection';
import PricingSection from './PricingSection';
import CtaBanner from './CtaBanner';
import Footer from './Footer';

export default function OrganizersPage() {
    return (
        <div style={{ minHeight: '100vh', background: 'var(--mt-offwhite)' }}>
            <Navbar />
            <OrganizerHero />
            <TrustedBy />
            <FeaturesSection />
            <StatsSection />
            <PricingSection />
            <CtaBanner
                message="Cada día que esperas es una venta que se te escapa."
                ctaLabel="Empieza a vender hoy"
                ctaPath="/register"
            />
            <Footer />
        </div>
    );
}
