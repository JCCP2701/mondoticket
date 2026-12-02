import './landing-theme.css';
import Navbar from './Navbar';
import HeroSection from './HeroSection';
import EventsShowcase from './EventsShowcase';
import ConsumerFeaturesSection from './ConsumerFeaturesSection';
import StatsSection from './StatsSection';
import OrganizerTeaser from './OrganizerTeaser';
import Footer from './Footer';

export default function LandingPage() {
    return (
        <div style={{ minHeight: '100vh', background: 'var(--mt-offwhite)' }}>
            <Navbar />
            <HeroSection />
            <EventsShowcase />
            <ConsumerFeaturesSection />
            <StatsSection />
            <OrganizerTeaser />
            <Footer />
        </div>
    );
}
