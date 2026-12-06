import { ArrowLeft, Droplets, Sprout, ShieldAlert, Trees } from "lucide-react";
import PhoneStatusBar from "../components/PhoneStatusBar.jsx";

const metrics = [
  { label: "Water Depth", value: "35%", Icon: Droplets },
  { label: "Plant Health", value: "56%", Icon: Sprout },
  { label: "Soil Quality", value: "75%", Icon: Trees },
  { label: "Pest Risk", value: "10%", Icon: ShieldAlert }
];

export default function FieldScreen() {
  return (
    <div className="screen field-screen">
      <div className="field-map-image" />
      <div className="field-map-overlay" />
      <PhoneStatusBar light />
      <header className="field-topbar">
        <button className="back-button" aria-label="Back"><ArrowLeft size={18} /></button>
        <h3>My Garden field</h3>
        <div className="avatar avatar-small">AN</div>
      </header>
      <div className="field-summary">
        <div><span>Total Area</span><strong>12 Hectares</strong></div>
        <div><span>Plant Age</span><strong>45 Days</strong></div>
        <div><span>Yield</span><strong>15 Tons</strong></div>
      </div>
      <div className="crop-tag"><span>🥕</span> Carrot</div>
      <div className="map-marker marker-one" />
      <div className="map-marker marker-two" />
      <div className="metrics-panel">
        {metrics.map(({ label, value, Icon }) => (
          <div className="metric" key={label}>
            <div className="metric-label"><span>{label}</span><Icon size={15} /></div>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
