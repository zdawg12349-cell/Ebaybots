export interface City {
  name: string;
  region: string;
  country: string;
  cc: string;
  lat: number;
  lon: number;
  /** relative population weight for picking */
  w: number;
}

export const CITIES: City[] = [
  { name: 'New York', region: 'NY', country: 'United States', cc: 'US', lat: 40.71, lon: -74.0, w: 9 },
  { name: 'Brooklyn', region: 'NY', country: 'United States', cc: 'US', lat: 40.68, lon: -73.94, w: 5 },
  { name: 'Los Angeles', region: 'CA', country: 'United States', cc: 'US', lat: 34.05, lon: -118.24, w: 8 },
  { name: 'San Diego', region: 'CA', country: 'United States', cc: 'US', lat: 32.72, lon: -117.16, w: 4 },
  { name: 'San Jose', region: 'CA', country: 'United States', cc: 'US', lat: 37.34, lon: -121.89, w: 4 },
  { name: 'San Francisco', region: 'CA', country: 'United States', cc: 'US', lat: 37.77, lon: -122.42, w: 4 },
  { name: 'Sacramento', region: 'CA', country: 'United States', cc: 'US', lat: 38.58, lon: -121.49, w: 2 },
  { name: 'Chicago', region: 'IL', country: 'United States', cc: 'US', lat: 41.88, lon: -87.63, w: 7 },
  { name: 'Houston', region: 'TX', country: 'United States', cc: 'US', lat: 29.76, lon: -95.37, w: 6 },
  { name: 'Dallas', region: 'TX', country: 'United States', cc: 'US', lat: 32.78, lon: -96.8, w: 5 },
  { name: 'Austin', region: 'TX', country: 'United States', cc: 'US', lat: 30.27, lon: -97.74, w: 4 },
  { name: 'San Antonio', region: 'TX', country: 'United States', cc: 'US', lat: 29.42, lon: -98.49, w: 3 },
  { name: 'El Paso', region: 'TX', country: 'United States', cc: 'US', lat: 31.76, lon: -106.49, w: 1 },
  { name: 'Phoenix', region: 'AZ', country: 'United States', cc: 'US', lat: 33.45, lon: -112.07, w: 5 },
  { name: 'Tucson', region: 'AZ', country: 'United States', cc: 'US', lat: 32.22, lon: -110.97, w: 2 },
  { name: 'Philadelphia', region: 'PA', country: 'United States', cc: 'US', lat: 39.95, lon: -75.17, w: 5 },
  { name: 'Pittsburgh', region: 'PA', country: 'United States', cc: 'US', lat: 40.44, lon: -79.99, w: 2 },
  { name: 'Jacksonville', region: 'FL', country: 'United States', cc: 'US', lat: 30.33, lon: -81.66, w: 3 },
  { name: 'Miami', region: 'FL', country: 'United States', cc: 'US', lat: 25.76, lon: -80.19, w: 5 },
  { name: 'Orlando', region: 'FL', country: 'United States', cc: 'US', lat: 28.54, lon: -81.38, w: 3 },
  { name: 'Tampa', region: 'FL', country: 'United States', cc: 'US', lat: 27.95, lon: -82.46, w: 3 },
  { name: 'Columbus', region: 'OH', country: 'United States', cc: 'US', lat: 39.96, lon: -83.0, w: 3 },
  { name: 'Cleveland', region: 'OH', country: 'United States', cc: 'US', lat: 41.5, lon: -81.69, w: 2 },
  { name: 'Cincinnati', region: 'OH', country: 'United States', cc: 'US', lat: 39.1, lon: -84.51, w: 2 },
  { name: 'Charlotte', region: 'NC', country: 'United States', cc: 'US', lat: 35.23, lon: -80.84, w: 3 },
  { name: 'Raleigh', region: 'NC', country: 'United States', cc: 'US', lat: 35.78, lon: -78.64, w: 2 },
  { name: 'Indianapolis', region: 'IN', country: 'United States', cc: 'US', lat: 39.77, lon: -86.16, w: 3 },
  { name: 'Seattle', region: 'WA', country: 'United States', cc: 'US', lat: 47.61, lon: -122.33, w: 4 },
  { name: 'Spokane', region: 'WA', country: 'United States', cc: 'US', lat: 47.66, lon: -117.43, w: 1 },
  { name: 'Denver', region: 'CO', country: 'United States', cc: 'US', lat: 39.74, lon: -104.99, w: 4 },
  { name: 'Boulder', region: 'CO', country: 'United States', cc: 'US', lat: 40.01, lon: -105.27, w: 1 },
  { name: 'Washington', region: 'DC', country: 'United States', cc: 'US', lat: 38.91, lon: -77.04, w: 3 },
  { name: 'Boston', region: 'MA', country: 'United States', cc: 'US', lat: 42.36, lon: -71.06, w: 4 },
  { name: 'Nashville', region: 'TN', country: 'United States', cc: 'US', lat: 36.16, lon: -86.78, w: 3 },
  { name: 'Memphis', region: 'TN', country: 'United States', cc: 'US', lat: 35.15, lon: -90.05, w: 2 },
  { name: 'Detroit', region: 'MI', country: 'United States', cc: 'US', lat: 42.33, lon: -83.05, w: 3 },
  { name: 'Grand Rapids', region: 'MI', country: 'United States', cc: 'US', lat: 42.96, lon: -85.67, w: 1 },
  { name: 'Portland', region: 'OR', country: 'United States', cc: 'US', lat: 45.52, lon: -122.68, w: 3 },
  { name: 'Las Vegas', region: 'NV', country: 'United States', cc: 'US', lat: 36.17, lon: -115.14, w: 3 },
  { name: 'Reno', region: 'NV', country: 'United States', cc: 'US', lat: 39.53, lon: -119.81, w: 1 },
  { name: 'Louisville', region: 'KY', country: 'United States', cc: 'US', lat: 38.25, lon: -85.76, w: 2 },
  { name: 'Baltimore', region: 'MD', country: 'United States', cc: 'US', lat: 39.29, lon: -76.61, w: 2 },
  { name: 'Milwaukee', region: 'WI', country: 'United States', cc: 'US', lat: 43.04, lon: -87.91, w: 2 },
  { name: 'Madison', region: 'WI', country: 'United States', cc: 'US', lat: 43.07, lon: -89.4, w: 1 },
  { name: 'Albuquerque', region: 'NM', country: 'United States', cc: 'US', lat: 35.08, lon: -106.65, w: 2 },
  { name: 'Kansas City', region: 'MO', country: 'United States', cc: 'US', lat: 39.1, lon: -94.58, w: 2 },
  { name: 'St. Louis', region: 'MO', country: 'United States', cc: 'US', lat: 38.63, lon: -90.2, w: 2 },
  { name: 'Atlanta', region: 'GA', country: 'United States', cc: 'US', lat: 33.75, lon: -84.39, w: 5 },
  { name: 'Savannah', region: 'GA', country: 'United States', cc: 'US', lat: 32.08, lon: -81.09, w: 1 },
  { name: 'Minneapolis', region: 'MN', country: 'United States', cc: 'US', lat: 44.98, lon: -93.27, w: 3 },
  { name: 'New Orleans', region: 'LA', country: 'United States', cc: 'US', lat: 29.95, lon: -90.07, w: 2 },
  { name: 'Salt Lake City', region: 'UT', country: 'United States', cc: 'US', lat: 40.76, lon: -111.89, w: 2 },
  { name: 'Omaha', region: 'NE', country: 'United States', cc: 'US', lat: 41.26, lon: -95.93, w: 1 },
  { name: 'Oklahoma City', region: 'OK', country: 'United States', cc: 'US', lat: 35.47, lon: -97.52, w: 2 },
  { name: 'Birmingham', region: 'AL', country: 'United States', cc: 'US', lat: 33.52, lon: -86.8, w: 1 },
  { name: 'Richmond', region: 'VA', country: 'United States', cc: 'US', lat: 37.54, lon: -77.44, w: 2 },
  { name: 'Honolulu', region: 'HI', country: 'United States', cc: 'US', lat: 21.31, lon: -157.86, w: 1 },
  { name: 'Anchorage', region: 'AK', country: 'United States', cc: 'US', lat: 61.22, lon: -149.9, w: 1 },
  { name: 'Boise', region: 'ID', country: 'United States', cc: 'US', lat: 43.62, lon: -116.2, w: 1 },
  { name: 'Burlington', region: 'VT', country: 'United States', cc: 'US', lat: 44.48, lon: -73.21, w: 1 },
  { name: 'Portland', region: 'ME', country: 'United States', cc: 'US', lat: 43.66, lon: -70.26, w: 1 },
  { name: 'Providence', region: 'RI', country: 'United States', cc: 'US', lat: 41.82, lon: -71.41, w: 1 },
  { name: 'Toronto', region: 'ON', country: 'Canada', cc: 'CA', lat: 43.65, lon: -79.38, w: 3 },
  { name: 'Vancouver', region: 'BC', country: 'Canada', cc: 'CA', lat: 49.28, lon: -123.12, w: 2 },
  { name: 'Montreal', region: 'QC', country: 'Canada', cc: 'CA', lat: 45.5, lon: -73.57, w: 2 },
  { name: 'Calgary', region: 'AB', country: 'Canada', cc: 'CA', lat: 51.05, lon: -114.07, w: 1 },
  { name: 'London', region: 'England', country: 'United Kingdom', cc: 'GB', lat: 51.51, lon: -0.13, w: 3 },
  { name: 'Manchester', region: 'England', country: 'United Kingdom', cc: 'GB', lat: 53.48, lon: -2.24, w: 1 },
  { name: 'Glasgow', region: 'Scotland', country: 'United Kingdom', cc: 'GB', lat: 55.86, lon: -4.25, w: 1 },
  { name: 'Berlin', region: 'Berlin', country: 'Germany', cc: 'DE', lat: 52.52, lon: 13.4, w: 2 },
  { name: 'Munich', region: 'Bavaria', country: 'Germany', cc: 'DE', lat: 48.14, lon: 11.58, w: 1 },
  { name: 'Paris', region: 'Île-de-France', country: 'France', cc: 'FR', lat: 48.86, lon: 2.35, w: 2 },
  { name: 'Lyon', region: 'Auvergne-Rhône-Alpes', country: 'France', cc: 'FR', lat: 45.76, lon: 4.84, w: 1 },
  { name: 'Milan', region: 'Lombardy', country: 'Italy', cc: 'IT', lat: 45.46, lon: 9.19, w: 1 },
  { name: 'Madrid', region: 'Madrid', country: 'Spain', cc: 'ES', lat: 40.42, lon: -3.7, w: 1 },
  { name: 'Amsterdam', region: 'North Holland', country: 'Netherlands', cc: 'NL', lat: 52.37, lon: 4.9, w: 1 },
  { name: 'Stockholm', region: 'Stockholm', country: 'Sweden', cc: 'SE', lat: 59.33, lon: 18.07, w: 1 },
  { name: 'Tokyo', region: 'Tokyo', country: 'Japan', cc: 'JP', lat: 35.68, lon: 139.69, w: 2 },
  { name: 'Osaka', region: 'Osaka', country: 'Japan', cc: 'JP', lat: 34.69, lon: 135.5, w: 1 },
  { name: 'Seoul', region: 'Seoul', country: 'South Korea', cc: 'KR', lat: 37.57, lon: 126.98, w: 1 },
  { name: 'Hong Kong', region: 'Hong Kong', country: 'Hong Kong', cc: 'HK', lat: 22.32, lon: 114.17, w: 2 },
  { name: 'Shenzhen', region: 'Guangdong', country: 'China', cc: 'CN', lat: 22.54, lon: 114.06, w: 2 },
  { name: 'Singapore', region: 'Singapore', country: 'Singapore', cc: 'SG', lat: 1.35, lon: 103.82, w: 1 },
  { name: 'Sydney', region: 'NSW', country: 'Australia', cc: 'AU', lat: -33.87, lon: 151.21, w: 2 },
  { name: 'Melbourne', region: 'VIC', country: 'Australia', cc: 'AU', lat: -37.81, lon: 144.96, w: 1 },
  { name: 'Auckland', region: 'Auckland', country: 'New Zealand', cc: 'NZ', lat: -36.85, lon: 174.76, w: 1 },
  { name: 'Mexico City', region: 'CDMX', country: 'Mexico', cc: 'MX', lat: 19.43, lon: -99.13, w: 1 },
  { name: 'São Paulo', region: 'SP', country: 'Brazil', cc: 'BR', lat: -23.55, lon: -46.63, w: 1 },
];

export const US_STATES = [
  'AL',
  'AK',
  'AZ',
  'AR',
  'CA',
  'CO',
  'CT',
  'DE',
  'DC',
  'FL',
  'GA',
  'HI',
  'ID',
  'IL',
  'IN',
  'IA',
  'KS',
  'KY',
  'LA',
  'ME',
  'MD',
  'MA',
  'MI',
  'MN',
  'MS',
  'MO',
  'MT',
  'NE',
  'NV',
  'NH',
  'NJ',
  'NM',
  'NY',
  'NC',
  'ND',
  'OH',
  'OK',
  'OR',
  'PA',
  'RI',
  'SC',
  'SD',
  'TN',
  'TX',
  'UT',
  'VT',
  'VA',
  'WA',
  'WV',
  'WI',
  'WY',
];

export function cityLabel(c: City): string {
  return c.cc === 'US' ? `${c.name}, ${c.region}` : `${c.name}, ${c.country}`;
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR;
  const dLon = (b.lon - a.lon) * toR;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Approximate lat/lon for a user-entered address: match a known city, else the state's biggest city, else NYC. */
export function locateAddress(city: string, region: string, country: string): { lat: number; lon: number; label: string } {
  const c = city.trim().toLowerCase();
  const r = region.trim().toUpperCase();
  const hit = CITIES.find((x) => x.name.toLowerCase() === c && (!r || x.region.toUpperCase() === r || (x.cc === 'US') === false)) ?? CITIES.find((x) => x.name.toLowerCase() === c);
  if (hit) return { lat: hit.lat, lon: hit.lon, label: cityLabel(hit) };
  const st = CITIES.filter((x) => x.region.toUpperCase() === r).sort((a, b) => b.w - a.w)[0];
  if (st) return { lat: st.lat + 0.3, lon: st.lon + 0.3, label: `${city || st.name}, ${st.region}` };
  const ctry = CITIES.find((x) => x.country.toLowerCase() === country.trim().toLowerCase() || x.cc.toLowerCase() === country.trim().toLowerCase());
  if (ctry) return { lat: ctry.lat, lon: ctry.lon, label: `${city || ctry.name}, ${ctry.country}` };
  return { lat: 40.71, lon: -74.0, label: city ? `${city}${region ? ', ' + region : ''}` : 'New York, NY' };
}
