import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import { polygonToLocalCoords, polygonCentroid } from '../../utils/geoUtils';
import MapSelectorModal from './MapSelectorModal';



function generateId(): string {
  return 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 8);
}

interface CreateBuildingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function CreateBuildingModal({ isOpen, onClose }: CreateBuildingModalProps) {
  const addObject = useSceneStore((s) => s.addObject);
  const [name, setName] = useState('My Building');
  const [width, setWidth] = useState('20');
  const [height, setHeight] = useState('10');
  const [depth, setDepth] = useState('15');
  const [posX, setPosX] = useState('0');
  const [posZ, setPosZ] = useState('0');

  const handleCreate = () => {
    const w = parseFloat(width) || 20;
    const h = parseFloat(height) || 10;
    const d = parseFloat(depth) || 15;
    const x = parseFloat(posX) || 0;
    const z = parseFloat(posZ) || 0;

    addObject({
      id: generateId(),
      name: name || 'Custom Building',
      type: 'building',
      position: [x, h / 2, z],
      rotation: [0, 0, 0],
      scale: [w, h, d],
      dimensions: { width: w, height: h, depth: d },
      material: { name: 'Concrete_Smooth', color: '#6a6a7a' },
      visible: true,
    });

    onClose();
    // Reset for next time
    setName('My Building');
    setWidth('20');
    setHeight('10');
    setDepth('15');
    setPosX('0');
    setPosZ('0');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.95 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="absolute top-full left-1/2 -translate-x-1/2 mt-[12px] z-30"
        >
          <div className="glass-strong rounded-xl p-[20px] w-[360px] shadow-modal">
            <div className="flex items-center justify-between mb-[16px]">
              <h3 className="font-geist text-[14px] font-semibold text-on-surface">Create Building</h3>
              <button onClick={onClose} className="icon text-on-surface-variant hover:text-on-surface text-[18px] transition-colors">close</button>
            </div>

            {/* Name */}
            <div className="mb-[12px]">
              <label className="font-geist text-[10px] font-semibold tracking-widest text-on-surface-variant uppercase mb-[4px] block">Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-black/20 border border-white/5 rounded px-[10px] py-[6px] text-on-surface font-geist text-[13px] outline-none focus:border-primary/40 transition-colors"
              />
            </div>

            {/* Dimensions */}
            <label className="font-geist text-[10px] font-semibold tracking-widest text-on-surface-variant uppercase mb-[6px] block">Dimensions (meters)</label>
            <div className="grid grid-cols-3 gap-[8px] mb-[12px]">
              {[
                { label: 'W', value: width, set: setWidth },
                { label: 'H', value: height, set: setHeight },
                { label: 'D', value: depth, set: setDepth },
              ].map(({ label, value, set }) => (
                <div key={label} className="bg-black/20 border border-white/5 rounded p-[8px]">
                  <span className="font-geist text-[10px] font-semibold tracking-widest text-on-surface-variant block mb-[2px]">{label}</span>
                  <input
                    type="text"
                    value={value}
                    onChange={(e) => set(e.target.value)}
                    className="value-input"
                  />
                </div>
              ))}
            </div>

            {/* Position */}
            <label className="font-geist text-[10px] font-semibold tracking-widest text-on-surface-variant uppercase mb-[6px] block">Position</label>
            <div className="grid grid-cols-2 gap-[8px] mb-[16px]">
              {[
                { label: 'X', value: posX, set: setPosX },
                { label: 'Z', value: posZ, set: setPosZ },
              ].map(({ label, value, set }) => (
                <div key={label} className="bg-black/20 border border-white/5 rounded p-[8px]">
                  <span className="font-geist text-[10px] font-semibold tracking-widest text-on-surface-variant block mb-[2px]">{label}</span>
                  <div className="flex items-end gap-[4px]">
                    <input
                      type="text"
                      value={value}
                      onChange={(e) => set(e.target.value)}
                      className="value-input flex-1"
                    />
                    <span className="font-geist text-[10px] text-on-surface-variant/50">m</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Actions */}
            <div className="flex gap-[8px]">
              <button
                onClick={onClose}
                className="flex-1 bg-white/5 hover:bg-white/10 text-on-surface-variant font-geist text-[12px] font-medium py-[8px] rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                className="flex-1 bg-primary hover:bg-primary-container text-on-primary font-geist text-[12px] font-semibold py-[8px] rounded-lg transition-colors shadow-[0_0_10px_rgba(173,198,255,0.2)]"
              >
                Add to Scene
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function TopBar() {
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showMapModal, setShowMapModal] = useState(false);

  const setMapCenter = useSceneStore((s) => s.setMapCenter);
  const addObject = useSceneStore((s) => s.addObject);
  const clearScene = useSceneStore((s) => s.clearScene);
  const requestSceneFocus = useUIStore((s) => s.requestSceneFocus);
  const workspacePanelOpen = useUIStore((s) => s.workspacePanelOpen);

  const handleImportArea = useCallback(async (bounds: any, mapFootprints?: any[][]) => {
    setShowMapModal(false);
    setIsLoading(true);
    setStatusMessage('Generating 3D environment...');

    try {
      const centerLat = bounds.getCenter().lat;
      const centerLng = bounds.getCenter().lng;
      setMapCenter({ lat: centerLat, lng: centerLng });
      clearScene();

      let landCenterX = 0;
      let landCenterZ = 0;
      let landWidth = 800;
      let landDepth = 800;
      let terrainFootprint: [number, number][] | undefined = undefined;

      if (mapFootprints && mapFootprints.length > 0) {
        // Convert all footprints to local coordinates
        const localFootprints = mapFootprints.map(fp => {
          const polygon: [number, number][] = fp.map((p: any) => [p.lng, p.lat]);
          return polygonToLocalCoords(polygon, centerLat, centerLng);
        });

        // Calculate areas to find the largest polygon (Land)
        const footprintsWithArea = localFootprints.map(fp => {
          // simple shoelace area from geoUtils (we must import calculatePolygonArea if not imported, or calculate inline)
          // Actually, we can just calculate inline to be safe if import fails
          let area = 0;
          for (let i = 0; i < fp.length; i++) {
            const j = (i + 1) % fp.length;
            area += fp[i][0] * fp[j][1] - fp[j][0] * fp[i][1];
          }
          return { points: fp, area: Math.abs(area / 2) };
        });

        // Sort by area descending
        footprintsWithArea.sort((a, b) => b.area - a.area);

        const landFp = footprintsWithArea[0].points;
        const centroid = polygonCentroid(landFp);
        
        // Normalize Land footprint relative to centroid
        terrainFootprint = landFp.map(([x, z]) => [
          x - centroid[0],
          z - centroid[1],
        ]);

        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const [x, z] of terrainFootprint) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
        }
        landWidth = maxX - minX;
        landDepth = maxZ - minZ;

        // Process smaller polygons as House Foundations
        for (let i = 1; i < footprintsWithArea.length; i++) {
          const foundationFp = footprintsWithArea[i].points;
          const foundCentroid = polygonCentroid(foundationFp);
          
          // Normalize Foundation footprint relative to its OWN centroid
          const normalizedFoundFp: [number, number][] = foundationFp.map(([x, z]) => [
            x - foundCentroid[0],
            z - foundCentroid[1],
          ]);

          let fMinX = Infinity, fMaxX = -Infinity, fMinZ = Infinity, fMaxZ = -Infinity;
          for (const [x, z] of normalizedFoundFp) {
            fMinX = Math.min(fMinX, x); fMaxX = Math.max(fMaxX, x);
            fMinZ = Math.min(fMinZ, z); fMaxZ = Math.max(fMaxZ, z);
          }
          
          // The position of the foundation must be offset by the land's centroid so they align perfectly
          const posX = foundCentroid[0] - centroid[0];
          const posZ = foundCentroid[1] - centroid[1];

          addObject({
            id: 'foundation-' + Date.now().toString(36) + '-' + i,
            name: 'House Foundation',
            type: 'osm-building', // Use osm-building to support custom extruded footprint
            position: [posX, 0, posZ],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            dimensions: {
              width: fMaxX - fMinX,
              height: 3, // Default 3 meters tall
              depth: fMaxZ - fMinZ,
            },
            material: {
              name: 'Concrete',
              color: '#d0d0d0',
            },
            footprint: normalizedFoundFp,
            visible: true,
          });
        }
      }

      // Create terrain/land object first (so it renders under buildings)
      const terrainId = 'terrain-' + Date.now().toString(36);
      addObject({
        id: terrainId,
        name: 'Imported Land Area',
        type: 'terrain',
        position: [landCenterX, 0, landCenterZ],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        dimensions: {
          width: Math.round(landWidth),
          height: 0,
          depth: Math.round(landDepth),
        },
        material: {
          name: 'Terrain_Ground',
          color: '#2a3a2a',
        },
        footprint: terrainFootprint,
        visible: true,
        locked: true,
      });
      requestSceneFocus([landCenterX, 0, landCenterZ], Math.max(landWidth, landDepth, 24));

      setStatusMessage(`✓ Environment successfully loaded`);
      setTimeout(() => setStatusMessage(''), 4000);
    } catch (err) {
      console.error('Failed to load environment:', err);
      setStatusMessage('Failed to load environment. Check connection and try again.');
      setTimeout(() => setStatusMessage(''), 5000);
    } finally {
      setIsLoading(false);
    }
  }, [setMapCenter, addObject, clearScene, requestSceneFocus]);

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.1 }}
      className={`pointer-events-auto absolute top-[24px] left-0 right-0 z-20 flex justify-center px-[80px] transition-[right] duration-300 ease-jaza ${workspacePanelOpen ? 'min-[901px]:right-[300px]' : 'min-[901px]:right-0'} max-[900px]:top-[14px] max-[900px]:left-[72px] max-[900px]:right-[8px] max-[900px]:px-0`}
    >
      <div className="flex flex-col items-center relative">
        <div className="glass rounded-full flex items-center px-[16px] py-[8px] transition-all duration-300 max-[900px]:w-full max-[900px]:justify-center max-[900px]:px-[8px] max-[900px]:py-[5px]">
          <button
            onClick={() => setShowMapModal(true)}
            disabled={isLoading}
            className="flex items-center gap-[8px] text-on-surface font-geist text-[14px] px-[12px] py-[6px] rounded-lg hover:bg-white/10 transition-colors disabled:opacity-50"
          >
            <span className="icon text-primary text-[20px]">public</span>
            <span className="max-[900px]:hidden">Select Import Area on Map</span>
          </button>
          
          <div className="w-px h-[24px] bg-white/10 mx-[10px] max-[900px]:mx-[5px]" />

          {/* Add Human Scale Reference */}
          <button
            id="add-human-btn"
            onClick={() => {
              const humanId = 'human-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);
              addObject({
                id: humanId,
                name: 'Human Reference',
                type: 'human-scale',
                position: [0, 0, 0],
                rotation: [0, 0, 0],
                scale: [1, 1, 1],
                dimensions: { width: 0.45, height: 1.75, depth: 0.25 },
                material: { name: 'Human', color: '#4a6fa5' },
                visible: true,
              });
            }}
            title="Place a 1.75m human figure for scale reference"
            className="bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 font-geist text-[12px] font-medium tracking-wide px-[14px] py-[7px] rounded-full transition-all duration-300 flex items-center gap-[6px] whitespace-nowrap"
          >
            <span className="icon text-[16px]">person</span>
            <span className="max-[900px]:hidden">Human</span>
          </button>

          <button
            id="create-building-btn"
            onClick={() => setShowCreateModal(!showCreateModal)}
            className="bg-primary/10 hover:bg-primary/20 text-primary font-geist text-[12px] font-medium tracking-wide px-[14px] py-[7px] rounded-full transition-all duration-300 flex items-center gap-[6px] whitespace-nowrap"
          >
            <span className="icon text-[16px]">add_box</span>
            <span className="max-[900px]:hidden">Create</span>
          </button>
        </div>

        {/* Map Selector Modal */}
        <MapSelectorModal
          isOpen={showMapModal}
          onClose={() => setShowMapModal(false)}
          onImport={handleImportArea}
        />

        {/* Create Building Modal */}
        <CreateBuildingModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
        />

        {statusMessage && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mt-[8px]"
          >
            <span className="text-on-surface-variant/60 font-geist text-[11px] tracking-wide bg-surface/60 backdrop-blur-md px-[12px] py-[4px] rounded-full">
              {statusMessage}
            </span>
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
