import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapContainer, TileLayer, useMap, useMapEvents, Polygon, Polyline, Marker } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix for default Leaflet icon issues in React
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

interface MapSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (bounds: L.LatLngBounds, footprint?: L.LatLng[]) => void;
}

// A helper component to read the bounds and handle drawing
function MapInteractionHandler({ 
  setBounds, 
  polygonPoints, 
  setPolygonPoints 
}: { 
  setBounds: (b: L.LatLngBounds) => void,
  polygonPoints: L.LatLng[],
  setPolygonPoints: (pts: L.LatLng[]) => void
}) {
  const map = useMap();

  useEffect(() => {
    // Initial bounds
    setBounds(map.getBounds());

    const updateBounds = () => {
      setBounds(map.getBounds());
    };

    map.on('moveend', updateBounds);
    map.on('zoomend', updateBounds);

    return () => {
      map.off('moveend', updateBounds);
      map.off('zoomend', updateBounds);
    };
  }, [map, setBounds]);

  useMapEvents({
    click(e) {
      setPolygonPoints([...polygonPoints, e.latlng]);
    }
  });

  return (
    <>
      {polygonPoints.length > 1 && (
        <Polyline positions={polygonPoints} pathOptions={{ color: '#8aca8a', weight: 3, dashArray: '5, 5' }} />
      )}
      {polygonPoints.length > 2 && (
        <Polygon positions={polygonPoints} pathOptions={{ color: '#8aca8a', weight: 3, fillColor: '#8aca8a', fillOpacity: 0.3 }} />
      )}
    </>
  );
}

export default function MapSelectorModal({ isOpen, onClose, onImport }: MapSelectorModalProps) {
  const [bounds, setBounds] = useState<L.LatLngBounds | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [polygonPoints, setPolygonPoints] = useState<L.LatLng[]>([]);
  const mapRef = useRef<L.Map>(null);

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}`);
      const data = await res.json();
      if (data && data.length > 0) {
        const { lat, lon } = data[0];
        if (mapRef.current) {
          mapRef.current.setView([parseFloat(lat), parseFloat(lon)], 16);
        }
      } else {
        alert('Location not found');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-auto">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />

          {/* Modal Content */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="relative w-[800px] max-w-[90vw] h-[600px] max-h-[90vh] glass-strong shadow-modal rounded-2xl overflow-hidden flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-[20px] py-[16px] border-b border-white/10 shrink-0">
              <h2 className="font-geist text-[18px] font-semibold text-on-surface flex items-center gap-[8px]">
                <span className="icon text-primary">public</span>
                Select Area to Import
              </h2>
              <button onClick={onClose} className="icon text-on-surface-variant hover:text-on-surface transition-colors">
                close
              </button>
            </div>

            {/* Toolbar */}
            <div className="px-[20px] py-[12px] flex items-center gap-[12px] bg-black/20 shrink-0">
              <div className="flex-1 flex items-center bg-black/20 border border-white/10 rounded-lg px-[12px] py-[8px] focus-within:border-primary/50 transition-colors">
                <span className="icon text-[18px] text-on-surface-variant mr-[8px]">search</span>
                <input
                  type="text"
                  placeholder="Search city, address, coordinates..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  className="bg-transparent border-none focus:ring-0 text-on-surface font-geist text-[14px] w-full placeholder-on-surface-variant/50 outline-none"
                />
              </div>
              <button
                onClick={handleSearch}
                disabled={isSearching || !searchQuery.trim()}
                className="bg-surface hover:bg-surface-variant disabled:opacity-50 text-on-surface px-[16px] py-[8px] rounded-lg font-geist text-[13px] font-medium transition-colors"
              >
                {isSearching ? 'Searching...' : 'Search'}
              </button>
            </div>

            {/* Map Area */}
            <div className="relative flex-1 bg-black/50 overflow-hidden cursor-crosshair">
              <MapContainer
                center={[42.87, 74.59]} // Default Bishkek
                zoom={16}
                style={{ width: '100%', height: '100%', cursor: 'crosshair' }}
                ref={mapRef}
                zoomControl={false}
              >
                {/* High Resolution Satellite Layer (Google Earth style) */}
                <TileLayer
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                  attribution="Tiles &copy; Esri"
                />
                {/* Overlay for Boundaries and Labels (more accurate) */}
                <TileLayer
                  url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png"
                />
                <MapInteractionHandler 
                  setBounds={setBounds} 
                  polygonPoints={polygonPoints}
                  setPolygonPoints={setPolygonPoints}
                />
              </MapContainer>

              {/* Toolbar floating over map */}
              <div className="absolute top-[20px] left-[20px] z-[400] flex flex-col gap-[8px]">
                <button
                  className="w-[40px] h-[40px] rounded-full flex items-center justify-center transition-all bg-primary text-on-primary shadow-[0_0_15px_rgba(173,198,255,0.4)]"
                  title="Draw Custom Polygon"
                >
                  <span className="icon">edit</span>
                </button>
                {polygonPoints.length > 0 && (
                  <button
                    onClick={() => setPolygonPoints([])}
                    className="w-[40px] h-[40px] rounded-full flex items-center justify-center transition-all bg-error/80 text-on-error hover:bg-error backdrop-blur-md mt-[8px]"
                    title="Clear Polygon"
                  >
                    <span className="icon">delete</span>
                  </button>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-[20px] py-[16px] border-t border-white/10 flex items-center justify-between shrink-0 bg-black/20">
              <span className="font-geist text-[12px] text-on-surface-variant">
                Click to draw your custom land shape. Minimum 3 points required. You can still click and drag to pan.
              </span>
              <div className="flex gap-[12px]">
                <button
                  onClick={onClose}
                  className="bg-white/5 hover:bg-white/10 text-on-surface px-[20px] py-[10px] rounded-lg font-geist text-[14px] font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (polygonPoints.length >= 3) {
                      // Compute bounds of the drawn polygon
                      const polyBounds = L.latLngBounds(polygonPoints);
                      onImport(polyBounds, polygonPoints);
                    }
                  }}
                  disabled={polygonPoints.length < 3}
                  className="bg-primary hover:bg-primary-container text-on-primary px-[24px] py-[10px] rounded-lg font-geist text-[14px] font-semibold transition-colors shadow-[0_0_15px_rgba(173,198,255,0.2)] disabled:opacity-50"
                >
                  Import Area
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
