// Address search using OpenStreetMap's free Nominatim service.
// Usage policy: max 1 request/second, no search-as-you-type. We only search
// when the user submits, which keeps us well inside it.

import type { LatLng } from './core/geo';

export interface GeocodeResult {
  label: string;
  position: LatLng;
}

export async function geocode(query: string): Promise<GeocodeResult[]> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('q', query);
  url.searchParams.set('countrycodes', 'us');
  url.searchParams.set('limit', '5');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const rows = (await res.json()) as { display_name: string; lat: string; lon: string }[];
  return rows.map((r) => ({
    label: r.display_name.replace(/, United States$/, ''),
    position: { lat: Number(r.lat), lng: Number(r.lon) },
  }));
}
