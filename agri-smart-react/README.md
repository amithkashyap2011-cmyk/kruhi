# AgriSmart React UI

A Vite + React recreation of the supplied three-screen farm-management UI reference.

## Included
- Welcome / onboarding screen
- Home dashboard with weather card, field filters, crop cards and bottom navigation
- Field detail screen with farm summary and crop metrics
- Modular React components and a single global stylesheet

## Run locally
```bash
npm install
npm run dev
```

## Production build
```bash
npm run build
npm run preview
```

## Project structure
```text
src/
  App.jsx
  main.jsx
  components/
    BottomNav.jsx
    PhoneStatusBar.jsx
    WeatherCard.jsx
  data/
    farmData.js
  screens/
    DashboardScreen.jsx
    FieldScreen.jsx
    WelcomeScreen.jsx
  styles/
    global.css
```

Images are loaded from Unsplash URLs, so an internet connection is needed for those photos.
Change the image URLs and sample farm data in `src/data/farmData.js` to use your own assets and data.
