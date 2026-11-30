// Curated airport reference directory (IATA, name, city, country, IANA time zone).
// Static reference data used for autocomplete and time-zone labelling; mirrored into
// the `airports` table by supabase/migrations. Not flight data.
export interface Airport { iata: string; icao: string; name: string; city: string; country: string; tz: string; lat: number; lon: number }

export const AIRPORTS: Airport[] = [
  { iata: 'LOS', icao: 'DNMM', name: 'Murtala Muhammed International Airport', city: 'Lagos', country: 'Nigeria', tz: 'Africa/Lagos', lat: 6.5774, lon: 3.3212 },
  { iata: 'ABV', icao: 'DNAA', name: 'Nnamdi Azikiwe International Airport', city: 'Abuja', country: 'Nigeria', tz: 'Africa/Lagos', lat: 9.0068, lon: 7.2632 },
  { iata: 'PHC', icao: 'DNPO', name: 'Port Harcourt International Airport', city: 'Port Harcourt', country: 'Nigeria', tz: 'Africa/Lagos', lat: 5.0155, lon: 6.9496 },
  { iata: 'ACC', icao: 'DGAA', name: 'Kotoka International Airport', city: 'Accra', country: 'Ghana', tz: 'Africa/Accra', lat: 5.6052, lon: -0.1668 },
  { iata: 'NBO', icao: 'HKJK', name: 'Jomo Kenyatta International Airport', city: 'Nairobi', country: 'Kenya', tz: 'Africa/Nairobi', lat: -1.3192, lon: 36.9278 },
  { iata: 'ADD', icao: 'HAAB', name: 'Addis Ababa Bole International Airport', city: 'Addis Ababa', country: 'Ethiopia', tz: 'Africa/Addis_Ababa', lat: 8.9779, lon: 38.7993 },
  { iata: 'JNB', icao: 'FAOR', name: 'O. R. Tambo International Airport', city: 'Johannesburg', country: 'South Africa', tz: 'Africa/Johannesburg', lat: -26.1392, lon: 28.246 },
  { iata: 'CPT', icao: 'FACT', name: 'Cape Town International Airport', city: 'Cape Town', country: 'South Africa', tz: 'Africa/Johannesburg', lat: -33.9649, lon: 18.6017 },
  { iata: 'CAI', icao: 'HECA', name: 'Cairo International Airport', city: 'Cairo', country: 'Egypt', tz: 'Africa/Cairo', lat: 30.1219, lon: 31.4056 },
  { iata: 'CMN', icao: 'GMMN', name: 'Mohammed V International Airport', city: 'Casablanca', country: 'Morocco', tz: 'Africa/Casablanca', lat: 33.3675, lon: -7.5898 },
  { iata: 'LHR', icao: 'EGLL', name: 'London Heathrow Airport', city: 'London', country: 'United Kingdom', tz: 'Europe/London', lat: 51.47, lon: -0.4543 },
  { iata: 'LGW', icao: 'EGKK', name: 'London Gatwick Airport', city: 'London', country: 'United Kingdom', tz: 'Europe/London', lat: 51.1537, lon: -0.1821 },
  { iata: 'MAN', icao: 'EGCC', name: 'Manchester Airport', city: 'Manchester', country: 'United Kingdom', tz: 'Europe/London', lat: 53.3537, lon: -2.275 },
  { iata: 'CDG', icao: 'LFPG', name: 'Paris Charles de Gaulle Airport', city: 'Paris', country: 'France', tz: 'Europe/Paris', lat: 49.0097, lon: 2.5479 },
  { iata: 'AMS', icao: 'EHAM', name: 'Amsterdam Airport Schiphol', city: 'Amsterdam', country: 'Netherlands', tz: 'Europe/Amsterdam', lat: 52.3105, lon: 4.7683 },
  { iata: 'FRA', icao: 'EDDF', name: 'Frankfurt Airport', city: 'Frankfurt', country: 'Germany', tz: 'Europe/Berlin', lat: 50.0379, lon: 8.5622 },
  { iata: 'MUC', icao: 'EDDM', name: 'Munich Airport', city: 'Munich', country: 'Germany', tz: 'Europe/Berlin', lat: 48.3537, lon: 11.775 },
  { iata: 'MAD', icao: 'LEMD', name: 'Adolfo Suárez Madrid–Barajas Airport', city: 'Madrid', country: 'Spain', tz: 'Europe/Madrid', lat: 40.4983, lon: -3.5676 },
  { iata: 'BCN', icao: 'LEBL', name: 'Josep Tarradellas Barcelona–El Prat Airport', city: 'Barcelona', country: 'Spain', tz: 'Europe/Madrid', lat: 41.2974, lon: 2.0833 },
  { iata: 'FCO', icao: 'LIRF', name: 'Rome Fiumicino Airport', city: 'Rome', country: 'Italy', tz: 'Europe/Rome', lat: 41.8003, lon: 12.2389 },
  { iata: 'ZRH', icao: 'LSZH', name: 'Zurich Airport', city: 'Zurich', country: 'Switzerland', tz: 'Europe/Zurich', lat: 47.4582, lon: 8.5555 },
  { iata: 'IST', icao: 'LTFM', name: 'Istanbul Airport', city: 'Istanbul', country: 'Türkiye', tz: 'Europe/Istanbul', lat: 41.2753, lon: 28.7519 },
  { iata: 'DUB', icao: 'EIDW', name: 'Dublin Airport', city: 'Dublin', country: 'Ireland', tz: 'Europe/Dublin', lat: 53.4213, lon: -6.2701 },
  { iata: 'DXB', icao: 'OMDB', name: 'Dubai International Airport', city: 'Dubai', country: 'United Arab Emirates', tz: 'Asia/Dubai', lat: 25.2532, lon: 55.3657 },
  { iata: 'AUH', icao: 'OMAA', name: 'Zayed International Airport', city: 'Abu Dhabi', country: 'United Arab Emirates', tz: 'Asia/Dubai', lat: 24.433, lon: 54.6511 },
  { iata: 'DOH', icao: 'OTHH', name: 'Hamad International Airport', city: 'Doha', country: 'Qatar', tz: 'Asia/Qatar', lat: 25.2731, lon: 51.6081 },
  { iata: 'JED', icao: 'OEJN', name: 'King Abdulaziz International Airport', city: 'Jeddah', country: 'Saudi Arabia', tz: 'Asia/Riyadh', lat: 21.6796, lon: 39.1565 },
  { iata: 'DEL', icao: 'VIDP', name: 'Indira Gandhi International Airport', city: 'Delhi', country: 'India', tz: 'Asia/Kolkata', lat: 28.5562, lon: 77.1 },
  { iata: 'BOM', icao: 'VABB', name: 'Chhatrapati Shivaji Maharaj International Airport', city: 'Mumbai', country: 'India', tz: 'Asia/Kolkata', lat: 19.0896, lon: 72.8656 },
  { iata: 'SIN', icao: 'WSSS', name: 'Singapore Changi Airport', city: 'Singapore', country: 'Singapore', tz: 'Asia/Singapore', lat: 1.3644, lon: 103.9915 },
  { iata: 'HKG', icao: 'VHHH', name: 'Hong Kong International Airport', city: 'Hong Kong', country: 'Hong Kong SAR', tz: 'Asia/Hong_Kong', lat: 22.308, lon: 113.9185 },
  { iata: 'NRT', icao: 'RJAA', name: 'Narita International Airport', city: 'Tokyo', country: 'Japan', tz: 'Asia/Tokyo', lat: 35.772, lon: 140.3929 },
  { iata: 'HND', icao: 'RJTT', name: 'Tokyo Haneda Airport', city: 'Tokyo', country: 'Japan', tz: 'Asia/Tokyo', lat: 35.5494, lon: 139.7798 },
  { iata: 'ICN', icao: 'RKSI', name: 'Incheon International Airport', city: 'Seoul', country: 'South Korea', tz: 'Asia/Seoul', lat: 37.4602, lon: 126.4407 },
  { iata: 'PEK', icao: 'ZBAA', name: 'Beijing Capital International Airport', city: 'Beijing', country: 'China', tz: 'Asia/Shanghai', lat: 40.0799, lon: 116.6031 },
  { iata: 'PVG', icao: 'ZSPD', name: 'Shanghai Pudong International Airport', city: 'Shanghai', country: 'China', tz: 'Asia/Shanghai', lat: 31.1443, lon: 121.8083 },
  { iata: 'BKK', icao: 'VTBS', name: 'Suvarnabhumi Airport', city: 'Bangkok', country: 'Thailand', tz: 'Asia/Bangkok', lat: 13.69, lon: 100.7501 },
  { iata: 'SYD', icao: 'YSSY', name: 'Sydney Kingsford Smith Airport', city: 'Sydney', country: 'Australia', tz: 'Australia/Sydney', lat: -33.9399, lon: 151.1753 },
  { iata: 'MEL', icao: 'YMML', name: 'Melbourne Airport', city: 'Melbourne', country: 'Australia', tz: 'Australia/Melbourne', lat: -37.669, lon: 144.841 },
  { iata: 'AKL', icao: 'NZAA', name: 'Auckland Airport', city: 'Auckland', country: 'New Zealand', tz: 'Pacific/Auckland', lat: -37.0082, lon: 174.785 },
  { iata: 'JFK', icao: 'KJFK', name: 'John F. Kennedy International Airport', city: 'New York', country: 'United States', tz: 'America/New_York', lat: 40.6413, lon: -73.7781 },
  { iata: 'EWR', icao: 'KEWR', name: 'Newark Liberty International Airport', city: 'Newark', country: 'United States', tz: 'America/New_York', lat: 40.6895, lon: -74.1745 },
  { iata: 'IAD', icao: 'KIAD', name: 'Washington Dulles International Airport', city: 'Washington', country: 'United States', tz: 'America/New_York', lat: 38.9531, lon: -77.4565 },
  { iata: 'ATL', icao: 'KATL', name: 'Hartsfield–Jackson Atlanta International Airport', city: 'Atlanta', country: 'United States', tz: 'America/New_York', lat: 33.6407, lon: -84.4277 },
  { iata: 'IAH', icao: 'KIAH', name: 'George Bush Intercontinental Airport', city: 'Houston', country: 'United States', tz: 'America/Chicago', lat: 29.9902, lon: -95.3368 },
  { iata: 'ORD', icao: 'KORD', name: "O'Hare International Airport", city: 'Chicago', country: 'United States', tz: 'America/Chicago', lat: 41.9742, lon: -87.9073 },
  { iata: 'DFW', icao: 'KDFW', name: 'Dallas Fort Worth International Airport', city: 'Dallas', country: 'United States', tz: 'America/Chicago', lat: 32.8998, lon: -97.0403 },
  { iata: 'LAX', icao: 'KLAX', name: 'Los Angeles International Airport', city: 'Los Angeles', country: 'United States', tz: 'America/Los_Angeles', lat: 33.9416, lon: -118.4085 },
  { iata: 'SFO', icao: 'KSFO', name: 'San Francisco International Airport', city: 'San Francisco', country: 'United States', tz: 'America/Los_Angeles', lat: 37.6213, lon: -122.379 },
  { iata: 'YYZ', icao: 'CYYZ', name: 'Toronto Pearson International Airport', city: 'Toronto', country: 'Canada', tz: 'America/Toronto', lat: 43.6777, lon: -79.6248 },
  { iata: 'MEX', icao: 'MMMX', name: 'Mexico City International Airport', city: 'Mexico City', country: 'Mexico', tz: 'America/Mexico_City', lat: 19.4361, lon: -99.0719 },
  { iata: 'GRU', icao: 'SBGR', name: 'São Paulo/Guarulhos International Airport', city: 'São Paulo', country: 'Brazil', tz: 'America/Sao_Paulo', lat: -23.4356, lon: -46.4731 },
];

const byIata = new Map(AIRPORTS.map((a) => [a.iata, a]));
export const findAirport = (iata?: string) => (iata ? byIata.get(iata.toUpperCase()) : undefined);

export function searchAirports(q: string, limit = 7): Airport[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const scored = AIRPORTS.map((a) => {
    let score = 0;
    if (a.iata.toLowerCase() === s) score = 100;
    else if (a.iata.toLowerCase().startsWith(s)) score = 80;
    else if (a.city.toLowerCase().startsWith(s)) score = 60;
    else if (a.name.toLowerCase().includes(s)) score = 40;
    else if (a.country.toLowerCase().startsWith(s)) score = 20;
    return { a, score };
  }).filter((x) => x.score > 0);
  return scored.sort((x, y) => y.score - x.score).slice(0, limit).map((x) => x.a);
}
