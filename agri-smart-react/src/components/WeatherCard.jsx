import { MapPin, CloudSun } from "lucide-react";

export default function WeatherCard({ weather }) {
  return (
    <section className="weather-card">
      <div className="weather-top">
        <div>
          <div className="location-line"><MapPin size={15} /> {weather.location}</div>
          <div className="temperature">{weather.temperature}<sup>°C</sup></div>
          <div className="weather-date">{weather.date}</div>
        </div>
        <div className="weather-condition">
          <CloudSun size={42} strokeWidth={1.4} />
          <span>{weather.condition}</span>
        </div>
      </div>
      <div className="weather-stats">
        <div><span>Humidity</span><strong>{weather.humidity}</strong></div>
        <div><span>Precipitation</span><strong>{weather.precipitation}</strong></div>
        <div><span>Wind speed</span><strong>{weather.wind}</strong></div>
      </div>
    </section>
  );
}
