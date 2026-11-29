import React, { useEffect, useState } from 'react';
import { GoogleMap, LoadScript, Marker } from '@react-google-maps/api';
import { ExternalLink, LocateFixed, MapPin } from 'lucide-react';
import { API_BASE_URL } from '../services/api';
import LocalizedText from './LocalizedText';

type Location = { lat: number; lng: number };
type Place = {
  place_id: string; name: string; address?: string; phone?: string;
  rating?: number | null; reviews?: number | null; location?: Location;
};

const mapsApiKey = import.meta.env.VITE_LAWYER_API_KEY?.trim();

function mapsSearch(query: string, placeId?: string) {
  const params = new URLSearchParams({ api: '1', query });
  if (placeId) params.set('query_place_id', placeId);
  return 'https://www.google.com/maps/search/?' + params;
}

function distanceKm(start: Location, end: Location) {
  const radians = Math.PI / 180;
  const a = Math.sin((end.lat - start.lat) * radians / 2) ** 2
    + Math.cos(start.lat * radians) * Math.cos(end.lat * radians) * Math.sin((end.lng - start.lng) * radians / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export default function Advocate() {
  const [area, setArea] = useState('');
  const [position, setPosition] = useState<Location | null>(null);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [sort, setSort] = useState('distance');
  const [showMap, setShowMap] = useState(false);

  useEffect(() => {
    if (!position) return;
    const controller = new AbortController();
    async function loadPlaces(location: Location) {
      try {
        const health = await fetch(API_BASE_URL + '/health', { signal: controller.signal });
        if (!health.ok || (await health.json()).services?.places !== 'configured') return;
        setMessage('Looking for nearby advocates…');
        const params = new URLSearchParams({ lat: String(location.lat), lng: String(location.lng) });
        const response = await fetch(API_BASE_URL + '/api/lawyers/nearby?' + params, { signal: controller.signal });
        if (!response.ok) throw new Error('Lookup failed');
        const { results } = await response.json();
        setPlaces(results);
        setMessage(results.length ? '' : 'No nearby listings were returned. You can search a wider area on Google Maps.');
      } catch {
        if (!controller.signal.aborted) setMessage('Nearby listings are unavailable. You can still search on Google Maps.');
      }
    }
    loadPlaces(position);
    return () => controller.abort();
  }, [position]);

  function locate() {
    if (!navigator.geolocation) {
      setMessage('Location is unavailable on this device. Enter your city or district.');
      return;
    }
    setLocating(true);
    setMessage('Waiting for location permission…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setPosition({ lat: coords.latitude, lng: coords.longitude });
      setArea('');
      setMessage('Location ready. Open Google Maps to see advocates nearby.');
      setLocating(false);
    }, () => {
      setMessage('Could not access your location. Enter your city or district, or open the legal aid directory.');
      setLocating(false);
    }, { timeout: 10000, maximumAge: 60000 });
  }

  const city = area.trim();
  const query = city ? 'advocates in ' + city + ', India' : position
    ? 'advocates near ' + position.lat + ',' + position.lng : 'advocates near me';
  const listings = places.map(place => ({
    ...place, distance: position && place.location ? distanceKm(position, place.location) : null
  })).sort((a, b) => sort === 'rating' ? (b.rating ?? 0) - (a.rating ?? 0)
    : (a.distance ?? Infinity) - (b.distance ?? Infinity));

  return (
    <section className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-violet-50 py-12 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <h2 className="text-3xl font-bold text-gray-900"><LocalizedText text="Find an Advocate" /></h2>
        <div className="rounded-2xl border bg-white p-6 shadow-sm space-y-4">
          <h3 className="flex gap-2 items-center text-xl font-semibold"><MapPin aria-hidden="true" className="text-blue-700" /><LocalizedText text="Advocates in your area" /></h3>
          <label htmlFor="advocate-city" className="block font-medium"><LocalizedText text="City or district" /></label>
          <input id="advocate-city" value={area} onChange={e => {
            setArea(e.target.value); setPosition(null); setPlaces([]); setMessage(''); setShowMap(false);
          }} maxLength={120} placeholder="e.g. Srinagar" className="w-full rounded-xl border px-4 py-2" />
          <div className="flex flex-wrap gap-3">
            <a href={mapsSearch(query)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-blue-700 text-white px-4 py-2">
              <LocalizedText text="Search on Google Maps" /><ExternalLink size={15} />
            </a>
            <button type="button" onClick={locate} disabled={locating} className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-blue-700 disabled:opacity-50">
              <LocateFixed size={16} /><LocalizedText text="Use my location" />
            </button>
          </div>
          <p className="text-sm text-gray-600"><LocalizedText text="Location is optional. Nearby searches use Google Maps." /></p>
          {message && <p role="status" className="text-sm"><LocalizedText text={message} /></p>}
        </div>
        <div className="rounded-2xl border bg-white p-6 shadow-sm space-y-3">
          <h3 className="text-xl font-semibold"><LocalizedText text="Legal aid in your state" /></h3>
          <p className="text-gray-700"><LocalizedText text="Find your State Legal Services Authority’s contact details in the National Legal Services Authority directory." /></p>
          <a href="https://nalsa.gov.in/directory/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-blue-700 underline">
            <LocalizedText text="Open the NALSA directory" /><ExternalLink size={15} />
          </a>
        </div>
        {mapsApiKey && position && (
          <div>
            <button onClick={() => setShowMap(!showMap)} className="rounded-xl border bg-white px-4 py-2"><LocalizedText text={showMap ? 'Hide map' : 'Show nearby map'} /></button>
            {showMap && <LoadScript googleMapsApiKey={mapsApiKey}>
              <GoogleMap center={position} zoom={13} mapContainerStyle={{ width: '100%', height: '300px' }}>
                <Marker position={position} />
                {listings.map(place => place.location && <Marker key={place.place_id} position={place.location} title={place.name} />)}
              </GoogleMap>
            </LoadScript>}
          </div>
        )}
        {listings.length > 0 && <div className="space-y-3">
          <div className="flex justify-between items-center gap-2">
            <h3 className="font-semibold"><LocalizedText text="Nearby listings from Google Maps" /></h3>
            <select aria-label="Sort nearby listings" value={sort} onChange={e => setSort(e.target.value)} className="border rounded-lg p-2">
              <option value="distance">Nearest first</option><option value="rating">Top rated</option>
            </select>
          </div>
          {listings.map(place => <article key={place.place_id} className="rounded-xl border bg-white p-4 space-y-1">
            <h4 className="font-semibold">{place.name}</h4>
            {place.address && <p>{place.address}</p>}
            {place.rating != null && <p>★ {place.rating}{place.reviews != null && ' (' + place.reviews + ')'}</p>}
            {place.distance != null && <p>{place.distance.toFixed(1)} km · <LocalizedText text="straight-line distance" /></p>}
            {place.phone && <a href={'tel:' + place.phone} className="block underline">{place.phone}</a>}
            <a href={mapsSearch(place.name, place.place_id)} target="_blank" rel="noreferrer" className="text-blue-700 underline"><LocalizedText text="View on Google Maps" /></a>
          </article>)}
        </div>}
      </div>
    </section>
  );
}
