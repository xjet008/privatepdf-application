import Navbar from "./_components/Navbar";
import Hero from "./_components/Hero";
import Features from "./_components/Features";
import Tools from "./_components/Tools";
import Privacy from "./_components/Privacy";
import Footer from "./_components/Footer";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[var(--color-background)]">
      <Navbar />
      <main>
        <Hero />
        <Features />
        <Tools />
        <Privacy />
      </main>
      <Footer />
    </div>
  );
}
