import { Bell, Bookmark, ChevronRight, Leaf, TreePine } from "lucide-react";
import PhoneStatusBar from "../components/PhoneStatusBar.jsx";
import WeatherCard from "../components/WeatherCard.jsx";
import BottomNav from "../components/BottomNav.jsx";
import { fields, weather } from "../data/farmData.js";

const filters = ["All", "Carrots", "Vegetable", "Fruit", "Pumpkin"];

export default function DashboardScreen({ activeTab, onTabChange }) {
  return (
    <div className="screen dashboard-screen">
      <PhoneStatusBar />
      <div className="dashboard-scroll">
        <header className="welcome-user">
          <div className="avatar avatar-small">AN</div>
          <div className="user-greeting"><span>Hi, Ancca Namrata</span><strong>Welcome back!</strong></div>
          <button className="icon-button notification" aria-label="Notifications"><Bell size={17} /></button>
        </header>
        <WeatherCard weather={weather} />
        <section className="fields-section">
          <div className="section-heading"><h3>{activeTab === "Home" ? "My Fields" : activeTab}</h3><button>See all <ChevronRight size={14} /></button></div>
          <div className="filter-row">
            {filters.map((filter, index) => <button key={filter} className={`filter-chip ${index === 0 ? "selected" : ""}`}>{filter}</button>)}
          </div>
          <div className="field-cards">
            {fields.map((field, index) => (
              <article className="field-card" key={field.id}>
                <div className="field-card-image" style={{ backgroundImage: `url(${field.image})` }}>
                  <button className="bookmark-button" aria-label="Save field"><Bookmark size={15} /></button>
                </div>
                <div className="field-card-copy">
                  <span className="card-category">{field.category}</span>
                  <h4>{field.title}</h4>
                  <p>{field.description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
        <section className="insight-strip">
          <div className="insight-icon"><Leaf size={17} /></div>
          <div><strong>Today’s farm insight</strong><span>Check soil moisture before irrigation.</span></div>
          <ChevronRight size={17} />
        </section>
      </div>
      <BottomNav activeTab={activeTab} onTabChange={onTabChange} />
    </div>
  );
}
