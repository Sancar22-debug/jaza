import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '@geoman-io/leaflet-geoman-free';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';

// Fix for default Leaflet icon issues in React
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

function MeasurementOverlays({ polygons }: { polygons: L.LatLng[][] }) {
  if (!polygons || polygons.length === 0) return null;

  const markers = [];
  
  for (let polyIdx = 0; polyIdx < polygons.length; polyIdx++) {
    const points = polygons[polyIdx];
    if (!points || points.length < 2) continue;

    for (let i = 0; i < points.length; i++) {
      const p1 = points[i];
      const isLast = i === points.length - 1;
      if (isLast && points.length < 3) continue;
      
      const p2 = isLast ? points[0] : points[i + 1];
      
      if (!p1 || !p2 || p1.lat === undefined || p2.lat === undefined) continue;

      const distance = p1.distanceTo(p2);
      const center = L.latLng((p1.lat + p2.lat) / 2, (p1.lng + p2.lng) / 2);
      
      const icon = L.divIcon({
        className: 'bg-transparent border-none',
        html: `<div class="bg-black/60 backdrop-blur-md text-primary font-mono text-[11px] font-semibold px-[6px] py-[2px] rounded border border-white/10 shadow-[0_2px_10px_rgba(0,0,0,0.5)]" style="transform: translate(-50%, -50%); width: max-content;">${distance.toFixed(1)}m</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      markers.push(<Marker key={`${polyIdx}-${i}-${p1.lat}-${p2.lat}`} position={center} icon={icon} interactive={false} />);
    }
  }

  return <>{markers}</>;
}

interface MapSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (bounds: L.LatLngBounds, footprints?: L.LatLng[][]) => void;
}

function GeomanSetup({ onShapesUpdate }: { onShapesUpdate: (pts: L.LatLng[][]) => void }) {
  const map = useMap();

  useEffect(() => {
    // Add Geoman controls
    map.pm.addControls({
      position: 'topleft',
      drawMarker: false,
      drawCircleMarker: false,
      drawPolyline: false,
      drawRectangle: true,
      drawPolygon: true,
      drawCircle: false,
      drawText: false,
      editMode: true,
      dragMode: true,
      cutPolygon: false,
      removalMode: true,
      rotateMode: false,
    });

    // Set geoman language and styling
    map.pm.setPathOptions({
      color: '#8aca8a',
      weight: 3,
      fillColor: '#8aca8a',
      fillOpacity: 0.3
    });

    // Enable global snapping and measurements
    (map.pm.setGlobalOptions as any)({
      snappable: true,
      snapDistance: 20,
      measurements: { measurement: true, displayFormat: 'metric' }
    });

    const updateShapes = () => {
      const allPolys: L.LatLng[][] = [];
      map.eachLayer((l: any) => {
        if (l.pm && l.pm._shape && l instanceof L.Polygon) {
          let latlngs = l.getLatLngs();
          if (Array.isArray(latlngs) && latlngs.length > 0) {
            if (Array.isArray(latlngs[0])) latlngs = latlngs[0];
            allPolys.push(latlngs as L.LatLng[]);
          }
        }
      });
      onShapesUpdate(allPolys);
    };

    map.on('pm:create', (e) => {
      let layer = e.layer;
      
      // If it's a rectangle, convert to polygon to allow vertex editing
      if (layer instanceof L.Rectangle) {
        const latlngs = layer.getLatLngs();
        layer.remove();
        layer = L.polygon(latlngs, map.pm.getGlobalOptions().pathOptions).addTo(map);
        (layer as any).pm.enable(); // enable editing on new layer
        (layer as any).pm._shape = 'Polygon'; // Fix: tag it so updateShapes catches it
      }

      updateShapes();

      // Listen for edits on this layer
      layer.on('pm:edit', updateShapes);
      layer.on('pm:dragend', updateShapes);
      layer.on('pm:markerdrag', updateShapes); // Real-time drag update
      layer.on('pm:drag', updateShapes); // Real-time whole polygon drag update
    });

    // Handle real-time tracking during shape drawing
    let activeWorkingLayer: any = null;
    map.on('pm:drawstart', (e) => {
      activeWorkingLayer = e.workingLayer;
    });
    
    const handleWorkingLayerChange = () => {
      if (activeWorkingLayer) {
        let latlngs = activeWorkingLayer.getLatLngs();
        if (latlngs && latlngs.length > 0) {
          if (Array.isArray(latlngs[0])) latlngs = latlngs[0];
          
          // Combine existing shapes with the one currently being drawn
          const existingPolys: L.LatLng[][] = [];
          map.eachLayer((l: any) => {
            if (l.pm && l.pm._shape && l instanceof L.Polygon && l !== activeWorkingLayer) {
              let lPts = l.getLatLngs();
              if (Array.isArray(lPts) && lPts.length > 0) {
                if (Array.isArray(lPts[0])) lPts = lPts[0];
                existingPolys.push(lPts as L.LatLng[]);
              }
            }
          });
          onShapesUpdate([...existingPolys, latlngs as L.LatLng[]]);
        }
      }
    };
    
    map.on('mousemove', handleWorkingLayerChange);
    
    map.on('pm:drawend', () => {
      activeWorkingLayer = null;
    });

    map.on('pm:remove', () => {
      // When a layer is removed, update shapes to remaining
      updateShapes();
    });

    return () => {
      map.pm.removeControls();
      map.off('pm:create');
      map.off('pm:remove');
      map.off('pm:drawstart');
      map.off('pm:drawend');
      map.off('mousemove', handleWorkingLayerChange);
    };
  }, [map, onShapesUpdate]);

  return null;
}

export default function MapSelectorModal({ isOpen, onClose, onImport }: MapSelectorModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [polygons, setPolygons] = useState<L.LatLng[][]>([]);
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
            <div className="relative flex-1 bg-black/50 overflow-hidden">
              <MapContainer
                center={[42.87, 74.59]} // Default Bishkek
                zoom={16}
                maxZoom={22}
                style={{ width: '100%', height: '100%' }}
                ref={mapRef}
                zoomControl={false}
              >
                {/* Most Recent Satellite Imagery (Google Maps) */}
                <TileLayer
                  url="https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"
                  attribution="&copy; Google Maps"
                  maxNativeZoom={20}
                  maxZoom={22}
                />
                {/* Overlay for Boundaries and Labels */}
                <TileLayer
                  url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png"
                  maxNativeZoom={20}
                  maxZoom={22}
                />
                
                <GeomanSetup onShapesUpdate={setPolygons} />
                <MeasurementOverlays polygons={polygons} />
              </MapContainer>
            </div>

            {/* Footer */}
            <div className="px-[20px] py-[16px] border-t border-white/10 flex items-center justify-between shrink-0 bg-black/20">
              <span className="font-geist text-[12px] text-on-surface-variant">
                Use the drawing tools on the top left to create or edit your import area.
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
                    if (polygons.length > 0) {
                      const allBounds = L.latLngBounds(polygons[0]);
                      for (let i = 1; i < polygons.length; i++) {
                        allBounds.extend(L.latLngBounds(polygons[i]));
                      }
                      onImport(allBounds, polygons);
                    }
                  }}
                  disabled={polygons.length === 0}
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
