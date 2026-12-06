import { useState } from "react";
import WelcomeScreen from "./screens/WelcomeScreen.jsx";
import DashboardScreen from "./screens/DashboardScreen.jsx";
import FieldScreen from "./screens/FieldScreen.jsx";

export default function App() {
  const [activeTab, setActiveTab] = useState("Home");

  return (
    <main className="showcase">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="showcase-heading">
        <span className="eyebrow">AGRICULTURE, REIMAGINED</span>
        <h1>Grow smarter.<br /><em>Farm better.</em></h1>
        <p>A connected farm experience for healthier crops, smarter decisions and better yields.</p>
      </header>

      <section className="device-stage" aria-label="AgriSmart app screens">
        <div className="device device-welcome">
          <WelcomeScreen onStart={() => setActiveTab("Home")} />
        </div>
        <div className="device device-dashboard">
          <DashboardScreen activeTab={activeTab} onTabChange={setActiveTab} />
        </div>
        <div className="device device-field">
          <FieldScreen />
        </div>
      </section>
      <footer className="showcase-footer">
        <span>AGRISMART</span>
        <span>One view of your entire farm.</span>
      </footer>
    </main>
  );
}
