import { BatteryFull, Signal, Wifi } from "lucide-react";

export default function PhoneStatusBar({ light = false }) {
  return (
    <div className={`status-bar ${light ? "status-light" : ""}`}>
      <span>9:41</span>
      <div className="status-icons">
        <Signal size={14} strokeWidth={2.5} />
        <Wifi size={15} strokeWidth={2.5} />
        <BatteryFull size={19} strokeWidth={2.3} />
      </div>
    </div>
  );
}
