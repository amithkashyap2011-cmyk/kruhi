import { Home, Sprout, Plus, ClipboardList, UserRound } from "lucide-react";

const items = [
  { label: "Home", Icon: Home },
  { label: "Fields", Icon: Sprout },
  { label: "Add", Icon: Plus },
  { label: "Reports", Icon: ClipboardList },
  { label: "Profile", Icon: UserRound }
];

export default function BottomNav({ activeTab, onTabChange }) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {items.map(({ label, Icon }) => (
        <button
          className={`nav-item ${activeTab === label ? "active" : ""} ${label === "Add" ? "nav-add" : ""}`}
          key={label}
          onClick={() => onTabChange(label)}
          aria-label={label}
        >
          <Icon size={label === "Add" ? 23 : 18} />
          {label !== "Add" && <span>{label}</span>}
        </button>
      ))}
    </nav>
  );
}
