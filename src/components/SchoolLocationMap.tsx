import React, { useEffect, useState } from 'react';
import {
  AdvancedMarker,
  Circle,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Crosshair,
  Layers,
  MapPin,
  Navigation,
  School,
  ShieldCheck,
} from 'lucide-react';

interface SchoolLocationMapProps {
  lat: number;
  lng: number;
  radiusMeter: number;
  schoolName: string;
  address?: string;
  editable?: boolean;
  heightClassName?: string;
  userLocation?: { lat: number; lng: number } | null;
  onLocationChange?: (lat: number, lng: number) => void;
  onRadiusChange?: (radius: number) => void;
}

export const SchoolLocationMap: React.FC<SchoolLocationMapProps> = ({
  lat,
  lng,
  radiusMeter,
  schoolName,
  address,
  editable = false,
  heightClassName = 'h-72 sm:h-80',
  userLocation,
  onLocationChange,
  onRadiusChange,
}) => {
  const [mapType, setMapType] = useState<'roadmap' | 'satellite'>('roadmap');
  const [currentCenter, setCurrentCenter] = useState<{ lat: number; lng: number }>({
    lat,
    lng,
  });
  const [zoom, setZoom] = useState(16);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    setCurrentCenter({ lat, lng });
  }, [lat, lng]);

  const handleGetCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('Peramban Anda tidak mendukung sensor Geolocation GPS.');
      return;
    }
    setIsLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const newLat = Number(pos.coords.latitude.toFixed(6));
        const newLng = Number(pos.coords.longitude.toFixed(6));
        setCurrentCenter({ lat: newLat, lng: newLng });
        setZoom(17);
        if (editable && onLocationChange) {
          onLocationChange(newLat, newLng);
        }
      },
      (err) => {
        setIsLocating(false);
        if (err.code === 1) {
          setGeoError('Izin akses lokasi GPS ditolak oleh peramban.');
        } else {
          setGeoError('Gagal mendeteksi koordinat GPS perangkat.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const radiusPresets = [50, 100, 150, 250, 500];

  return (
    <div className="space-y-3">
      {/* Map Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            <span>Peta Geofence Radius Sekolah</span>
          </span>
          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-mono-tabular font-medium text-[11px] border border-blue-200">
            Radius {radiusMeter} m
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMapType((prev) => (prev === 'roadmap' ? 'satellite' : 'roadmap'))}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
            title="Ganti Tampilan Peta"
          >
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            <span>{mapType === 'roadmap' ? 'Satelit' : 'Peta Jalan'}</span>
          </button>

          <button
            type="button"
            onClick={handleGetCurrentLocation}
            disabled={isLocating}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-medium transition-colors disabled:opacity-50"
            title="Gunakan Koordinat GPS Perangkat Saat Ini"
          >
            <Crosshair className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
            <span>{isLocating ? 'Mencari...' : 'GPS Saat Ini'}</span>
          </button>
        </div>
      </div>

      {geoError && (
        <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between">
          <span>{geoError}</span>
          <button
            type="button"
            onClick={() => setGeoError(null)}
            className="text-[11px] font-semibold underline hover:opacity-80"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Google Map Container with explicit CSS height */}
      <div className={`relative w-full ${heightClassName} rounded-xl overflow-hidden border border-slate-300 shadow-xs bg-slate-100`}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          center={currentCenter}
          zoom={zoom}
          mapTypeId={mapType}
          gestureHandling="greedy"
          disableDefaultUI={false}
          style={{ width: '100%', height: '100%' }}
          onClick={(e) => {
            if (editable && onLocationChange && e.detail.latLng) {
              const clickedLat = Number(e.detail.latLng.lat.toFixed(6));
              const clickedLng = Number(e.detail.latLng.lng.toFixed(6));
              onLocationChange(clickedLat, clickedLng);
              setCurrentCenter({ lat: clickedLat, lng: clickedLng });
            }
          }}
        >
          {/* School Marker (AdvancedMarker with Pin) */}
          <AdvancedMarker
            position={{ lat, lng }}
            title={schoolName}
            draggable={editable}
            onDragEnd={(e) => {
              if (editable && onLocationChange && e.latLng) {
                const newLat = Number(e.latLng.lat().toFixed(6));
                const newLng = Number(e.latLng.lng().toFixed(6));
                onLocationChange(newLat, newLng);
                setCurrentCenter({ lat: newLat, lng: newLng });
              }
            }}
          >
            <Pin
              background="#0A2540"
              borderColor="#0B63CE"
              glyphColor="#FFFFFF"
              scale={1.15}
            >
              <School className="w-4 h-4 text-white" />
            </Pin>
          </AdvancedMarker>

          {/* School Geofence Circle Overlay */}
          <Circle
            center={{ lat, lng }}
            radius={radiusMeter}
            strokeColor="#0B63CE"
            strokeOpacity={0.85}
            strokeWeight={2}
            fillColor="#3B82F6"
            fillOpacity={0.18}
            editable={editable}
            onRadiusChanged={(newR) => {
              if (editable && onRadiusChange && typeof newR === 'number') {
                onRadiusChange(Math.round(newR));
              }
            }}
            onCenterChanged={(newCenter) => {
              if (editable && onLocationChange && newCenter) {
                const cLat = Number(newCenter.lat().toFixed(6));
                const cLng = Number(newCenter.lng().toFixed(6));
                onLocationChange(cLat, cLng);
              }
            }}
          />

          {/* Optional User Location Marker */}
          {userLocation && (
            <AdvancedMarker
              position={userLocation}
              title="Posisi GPS Anda"
            >
              <div className="relative flex items-center justify-center">
                <span className="absolute w-8 h-8 rounded-full bg-emerald-500/30 animate-ping" />
                <Pin
                  background="#059669"
                  borderColor="#10B981"
                  glyphColor="#FFFFFF"
                  scale={1.05}
                >
                  <Navigation className="w-3.5 h-3.5 text-white" />
                </Pin>
              </div>
            </AdvancedMarker>
          )}
        </GoogleMap>

        {/* Floating Controls Overlay */}
        <div className="absolute top-2.5 left-2.5 z-10 bg-white/95 backdrop-blur-xs px-2.5 py-1.5 rounded-lg border border-slate-200/80 shadow-xs text-[11px] max-w-[85%] truncate">
          <div className="font-semibold text-slate-800 truncate flex items-center gap-1.5">
            <MapPin className="w-3 h-3 text-rose-600 shrink-0" />
            <span className="truncate">{schoolName}</span>
          </div>
          {address && (
            <p className="text-[10px] text-slate-500 truncate">{address}</p>
          )}
        </div>

        {editable && (
          <div className="absolute bottom-2.5 left-2.5 z-10 bg-white/95 backdrop-blur-xs px-2.5 py-1.5 rounded-lg border border-slate-200/80 shadow-xs text-[11px] text-slate-600">
            <span>Klik pada peta atau geser pin/lingkaran untuk memindahkan titik pusat sekolah.</span>
          </div>
        )}
      </div>

      {/* Radius Preset Buttons & Lat/Lng Info */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500 font-medium">Preset Radius:</span>
          {radiusPresets.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onRadiusChange?.(r)}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold font-mono-tabular transition-colors ${
                radiusMeter === r
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              {r}m
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-slate-500">
          <span>Lat: <strong className="text-slate-800">{lat.toFixed(5)}</strong></span>
          <span>·</span>
          <span>Lng: <strong className="text-slate-800">{lng.toFixed(5)}</strong></span>
        </div>
      </div>
    </div>
  );
};
