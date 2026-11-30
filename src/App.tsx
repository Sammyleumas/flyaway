import { BrowserRouter, Navigate, Route, Routes, Link } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Panel } from './components/States';
import Landing from './pages/Landing';
import FlightSearch from './pages/FlightSearch';
import FlightResults from './pages/FlightResults';
import FlightDetails from './pages/FlightDetails';
import Tracker from './pages/Tracker';
import { AirportDetail, AirportList } from './pages/Airports';
import Airlines from './pages/Airlines';
import MyTrips from './pages/MyTrips';
import { lazy, Suspense } from 'react';
// Map bundle (MapLibre) is loaded only on the tracking page.
const LiveTracking = lazy(() => import('./pages/LiveTracking'));
const FareDetails = lazy(() => import('./pages/FareDetails'));

export default function App() {
  return (
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Landing />} />
            <Route path="flights" element={<FlightSearch />} />
            <Route path="flights/results" element={<FlightResults />} />
            <Route path="flight/:date/:key" element={<FlightDetails />} />
            <Route path="fare/:id" element={<Suspense fallback={<div className="p-10 text-sm text-haze-400">Loading…</div>}><FareDetails /></Suspense>} />
            <Route path="track" element={<Tracker />} />
            <Route path="live" element={<Suspense fallback={<div className="p-10 text-sm text-haze-400">Loading map…</div>}><LiveTracking /></Suspense>} />
            <Route path="airports" element={<AirportList />} />
            <Route path="airports/:iata" element={<AirportDetail />} />
            <Route path="airlines" element={<Airlines />} />
            <Route path="saved" element={<MyTrips />} />
            {/* Accounts / admin need an identity provider + storage; old links land on My trips, which explains this. */}
            {['dashboard', 'login', 'register', 'admin'].map((p) => <Route key={p} path={p} element={<Navigate to="/saved" replace />} />)}
            <Route path="*" element={<div className="px-4 py-20"><Panel icon="empty" title="Page not found" action={<Link className="btn-primary" to="/">Back to FLYAWAY</Link>} /></div>} />
          </Route>
        </Routes>
      </BrowserRouter>
  );
}
