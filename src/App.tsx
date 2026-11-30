import { BrowserRouter, Route, Routes, Link } from 'react-router-dom';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { Panel } from './components/States';
import { AuthProvider } from './hooks/useAuth';
import Landing from './pages/Landing';
import FlightSearch from './pages/FlightSearch';
import FlightResults from './pages/FlightResults';
import FlightDetails from './pages/FlightDetails';
import Tracker from './pages/Tracker';
import { AirportDetail, AirportList } from './pages/Airports';
import Airlines from './pages/Airlines';
import Auth from './pages/Auth';
import Dashboard from './pages/Dashboard';
import Admin from './pages/Admin';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Landing />} />
            <Route path="flights" element={<FlightSearch />} />
            <Route path="flights/results" element={<FlightResults />} />
            <Route path="flight/:date/:key" element={<FlightDetails />} />
            <Route path="track" element={<Tracker />} />
            <Route path="airports" element={<AirportList />} />
            <Route path="airports/:iata" element={<AirportDetail />} />
            <Route path="airlines" element={<Airlines />} />
            <Route path="login" element={<Auth mode="login" />} />
            <Route path="register" element={<Auth mode="register" />} />
            <Route path="dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
            <Route path="admin" element={<RequireAuth admin><Admin /></RequireAuth>} />
            <Route path="*" element={<div className="px-4 py-20"><Panel icon="empty" title="Page not found" action={<Link className="btn-primary" to="/">Back to FLYAWAY</Link>} /></div>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
