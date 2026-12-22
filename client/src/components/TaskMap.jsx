import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatFCFA } from '../format';

// Marqueurs personnalisés (les icônes par défaut de Leaflet cassent avec Vite).
const pinIcon = (label, bg) =>
  L.divIcon({
    className: '',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${bg};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);color:#fff;font-size:11px;font-weight:800;font-family:monospace;">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 26],
    popupAnchor: [0, -24],
  });

const taskIcon = pinIcon('T', '#f97316');
const userIcon = L.divIcon({
  className: '',
  html: '<div style="width:16px;height:16px;border-radius:50%;background:#1e3a8a;border:3px solid #fff;box-shadow:0 0 0 2px #1e3a8a55,0 2px 6px rgba(0,0,0,.4);"></div>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

// Centre la carte sur l'ensemble des points (tâches + utilisateur).
function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 14);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 14 });
    }
  }, [map, points]);
  return null;
}

export default function TaskMap({ taches, userLat, userLng, onSelect }) {
  const points = [];
  const markers = [];

  for (const t of taches) {
    if (t.latitude == null || t.longitude == null) continue;
    const pos = [Number(t.latitude), Number(t.longitude)];
    points.push(pos);
    markers.push(
      <Marker
        key={t.id}
        position={pos}
        icon={taskIcon}
        eventHandlers={{ click: () => onSelect?.(t.id) }}
      >
        <Popup>
          <div className="text-sm">
            <p className="font-bold">{t.titre}</p>
            <p className="font-mono font-semibold text-orange-600 dark:text-orange-400">
              {formatFCFA(t.budget)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.categorie} · {t.quartier}
              {t.distance_km != null ? ` · ${t.distance_km} km` : ''}
            </p>
          </div>
        </Popup>
      </Marker>
    );
  }

  const hasUser = userLat != null && userLng != null;
  if (hasUser) points.push([Number(userLat), Number(userLng)]);

  if (points.length === 0) return null;

  return (
    <MapContainer
      center={points[0]}
      zoom={13}
      scrollWheelZoom={false}
      className="h-72 w-full rounded-xl"
      style={{ zIndex: 0 }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {markers}
      {hasUser && (
        <Marker position={[Number(userLat), Number(userLng)]} icon={userIcon}>
          <Popup>Ta position</Popup>
        </Marker>
      )}
      <FitBounds points={points} />
    </MapContainer>
  );
}
