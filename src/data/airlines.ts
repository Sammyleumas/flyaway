// Curated airline reference directory (IATA, ICAO, name, country, alliance).
// Mirrored into the `airlines` table. Not flight data.
export interface Airline { iata: string; icao: string; name: string; country: string; alliance?: 'Star Alliance' | 'oneworld' | 'SkyTeam' }

export const AIRLINES: Airline[] = [
  { iata: 'BA', icao: 'BAW', name: 'British Airways', country: 'United Kingdom', alliance: 'oneworld' },
  { iata: 'VS', icao: 'VIR', name: 'Virgin Atlantic', country: 'United Kingdom', alliance: 'SkyTeam' },
  { iata: 'P4', icao: 'APK', name: 'Air Peace', country: 'Nigeria' },
  { iata: 'W3', icao: 'ARA', name: 'Arik Air', country: 'Nigeria' },
  { iata: 'ET', icao: 'ETH', name: 'Ethiopian Airlines', country: 'Ethiopia', alliance: 'Star Alliance' },
  { iata: 'KQ', icao: 'KQA', name: 'Kenya Airways', country: 'Kenya', alliance: 'SkyTeam' },
  { iata: 'SA', icao: 'SAA', name: 'South African Airways', country: 'South Africa' },
  { iata: 'MS', icao: 'MSR', name: 'EgyptAir', country: 'Egypt', alliance: 'Star Alliance' },
  { iata: 'AT', icao: 'RAM', name: 'Royal Air Maroc', country: 'Morocco', alliance: 'oneworld' },
  { iata: 'EK', icao: 'UAE', name: 'Emirates', country: 'United Arab Emirates' },
  { iata: 'EY', icao: 'ETD', name: 'Etihad Airways', country: 'United Arab Emirates' },
  { iata: 'QR', icao: 'QTR', name: 'Qatar Airways', country: 'Qatar', alliance: 'oneworld' },
  { iata: 'TK', icao: 'THY', name: 'Turkish Airlines', country: 'Türkiye', alliance: 'Star Alliance' },
  { iata: 'AF', icao: 'AFR', name: 'Air France', country: 'France', alliance: 'SkyTeam' },
  { iata: 'KL', icao: 'KLM', name: 'KLM Royal Dutch Airlines', country: 'Netherlands', alliance: 'SkyTeam' },
  { iata: 'LH', icao: 'DLH', name: 'Lufthansa', country: 'Germany', alliance: 'Star Alliance' },
  { iata: 'LX', icao: 'SWR', name: 'SWISS', country: 'Switzerland', alliance: 'Star Alliance' },
  { iata: 'IB', icao: 'IBE', name: 'Iberia', country: 'Spain', alliance: 'oneworld' },
  { iata: 'EI', icao: 'EIN', name: 'Aer Lingus', country: 'Ireland' },
  { iata: 'AA', icao: 'AAL', name: 'American Airlines', country: 'United States', alliance: 'oneworld' },
  { iata: 'DL', icao: 'DAL', name: 'Delta Air Lines', country: 'United States', alliance: 'SkyTeam' },
  { iata: 'UA', icao: 'UAL', name: 'United Airlines', country: 'United States', alliance: 'Star Alliance' },
  { iata: 'AC', icao: 'ACA', name: 'Air Canada', country: 'Canada', alliance: 'Star Alliance' },
  { iata: 'SQ', icao: 'SIA', name: 'Singapore Airlines', country: 'Singapore', alliance: 'Star Alliance' },
  { iata: 'CX', icao: 'CPA', name: 'Cathay Pacific', country: 'Hong Kong SAR', alliance: 'oneworld' },
  { iata: 'NH', icao: 'ANA', name: 'All Nippon Airways', country: 'Japan', alliance: 'Star Alliance' },
  { iata: 'JL', icao: 'JAL', name: 'Japan Airlines', country: 'Japan', alliance: 'oneworld' },
  { iata: 'QF', icao: 'QFA', name: 'Qantas', country: 'Australia', alliance: 'oneworld' },
  { iata: 'AI', icao: 'AIC', name: 'Air India', country: 'India', alliance: 'Star Alliance' },
  { iata: 'LA', icao: 'LAN', name: 'LATAM Airlines', country: 'Chile' },
];

const byIata = new Map(AIRLINES.map((a) => [a.iata, a]));
export const findAirline = (iata?: string) => (iata ? byIata.get(iata.toUpperCase()) : undefined);
