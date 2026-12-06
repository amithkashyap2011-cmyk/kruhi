import { ArrowRight, ChevronRight } from "lucide-react";
import PhoneStatusBar from "../components/PhoneStatusBar.jsx";

export default function WelcomeScreen({ onStart }) {
  return (
    <div className="screen welcome-screen">
      <PhoneStatusBar light />
      <div className="welcome-image" />
      <div className="welcome-shade" />
      <div className="welcome-content">
        <div className="brand-mark"><span className="brand-leaf">✳</span> AGRISMART</div>
        <div className="welcome-copy">
          <span className="mini-kicker">THE FUTURE OF FARMING</span>
          <h2>Your farm.<br />Smarter.</h2>
          <p>Monitor crop health, optimize resources, and increase yield with data-driven insights.</p>
          <button className="get-started" onClick={onStart}>
            <span className="start-icon"><ArrowRight size={20} /></span>
            <strong>Get Started</strong>
            <span className="start-chevrons"><ChevronRight /><ChevronRight /></span>
          </button>
        </div>
        <div className="welcome-pagination"><i /><i /><i /></div>
      </div>
    </div>
  );
}
