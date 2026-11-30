import { BrowserRouter, Navigate, Route, Routes, Link } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Panel } from './components/States';
import Landing from './pages/Landing';
import FlightSearch from './pages/FlightSearch';
import FlightResults from './pages/FlightResults';
import FlightDetails from './pages/FlightDetails';
import Tracker from './pages/Tracker';
import { AirportDetail, AirportList } from './pages/Airports';
import Airlines from './pages/Airlines';
import { lazy, Suspense, type ReactNode } from 'react';
// Map bundle (MapLibre) is loaded only on the tracking page.
const LiveTracking = lazy(() => import('./pages/LiveTracking'));
const FareDetails = lazy(() => import('./pages/FareDetails'));
const MeLayout = lazy(() => import('./components/me/MeLayout'));
const MeOverview = lazy(() => import('./pages/me/Overview'));
const MyFlights = lazy(() => import('./pages/me/MyFlights'));
const SavedSearches = lazy(() => import('./pages/me/SavedSearches'));
const PriceAlerts = lazy(() => import('./pages/me/PriceAlerts'));
const Notifications = lazy(() => import('./pages/me/Notifications'));
const MeSettings = lazy(() => import('./pages/me/Settings'));
const Account = lazy(() => import('./pages/me/Account'));
const AdminApp = lazy(() => import('./pages/admin/AdminApp'));
const wait = (el: ReactNode) => <Suspense fallback={<div className="p-10 text-sm text-haze-400">Loading…</div>}>{el}</Suspense>;

export default function App() {
  return (
      <BrowserRouter>
        <Routes>
          {/* Admin has its own shell; every admin API call is authorized server-side. */}
          <Route path="admin/*" element={<ErrorBoundary area="admin">{wait(<AdminApp />)}</ErrorBoundary>} />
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
            <Route path="me" element={wait(<MeLayout />)}>
              <Route index element={wait(<MeOverview />)} />
              <Route path="flights" element={wait(<MyFlights />)} />
              <Route path="searches" element={wait(<SavedSearches />)} />
              <Route path="alerts" element={wait(<PriceAlerts />)} />
              <Route path="notifications" element={wait(<Notifications />)} />
              <Route path="settings" element={wait(<MeSettings />)} />
              <Route path="account" element={wait(<Account />)} />
            </Route>
            <Route path="saved" element={<Navigate to="/me/flights" replace />} />
            <Route path="dashboard" element={<Navigate to="/me" replace />} />
            {['login', 'register'].map((p) => <Route key={p} path={p} element={<Navigate to="/me/account" replace />} />)}
            <Route path="*" element={<div className="px-4 py-20"><Panel icon="empty" title="Page not found" action={<Link className="btn-primary" to="/">Back to FLYAWAY</Link>} /></div>} />
          </Route>
        </Routes>
      </BrowserRouter>
  );
}
