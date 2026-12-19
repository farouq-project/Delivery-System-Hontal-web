'use client';

import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Leaflet's default marker images come from the CDN (bundlers break the relative paths)
delete (L.Icon.Default.prototype as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl:       'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl:     'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

/** Keeps the map on the pin when the location changes (MapContainer's center only applies once) */
function FollowPin({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], Math.max(map.getZoom(), 16));
  }, [map, lat, lng]);
  return null;
}

/** A small map with the delivery pin, so the cashier can see at a glance whether the location is right */
export default function LocationPreview({ lat, lng }: { lat: number; lng: number }) {
  return (
    <div className="overflow-hidden rounded-md border border-gray-200">
      <MapContainer center={[lat, lng]} zoom={16} scrollWheelZoom={false} style={{ height: 160, width: '100%' }} attributionControl={false}>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Marker position={[lat, lng]} />
        <FollowPin lat={lat} lng={lng} />
      </MapContainer>
      <div className="flex items-center justify-between gap-2 bg-gray-50 px-2 py-1 text-[11px] text-gray-500">
        <span>© OpenStreetMap</span>
        <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline">
          Open in Google Maps
        </a>
      </div>
    </div>
  );
}
