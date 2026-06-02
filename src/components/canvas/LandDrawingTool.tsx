import { useState, useCallback, useEffect } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import { Line, Html } from '@react-three/drei';

export default function LandDrawingTool() {
  const toolMode = useSceneStore((s) => s.toolMode);
  const setToolMode = useSceneStore((s) => s.setToolMode);
  const addObject = useSceneStore((s) => s.addObject);
  const requestSceneFocus = useUIStore((s) => s.requestSceneFocus);

  const [points, setPoints] = useState<THREE.Vector3[]>([]);
  const [cursorPos, setCursorPos] = useState<THREE.Vector3 | null>(null);

  const isActive = toolMode === 'draw-land';

  // Handle keyboard events to finish drawing
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        if (e.key === 'Enter' && points.length >= 3) {
          // Generate Land
          const id = 'terrain-' + Date.now().toString(36);
          
          // Calculate centroid to center the object's origin
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          let sumX = 0, sumZ = 0;
          for (const p of points) {
             sumX += p.x;
             sumZ += p.z;
             if (p.x < minX) minX = p.x;
             if (p.x > maxX) maxX = p.x;
             if (p.z < minZ) minZ = p.z;
             if (p.z > maxZ) maxZ = p.z;
          }
          const cx = sumX / points.length;
          const cz = sumZ / points.length;
          const w = maxX - minX;
          const d = maxZ - minZ;

          // Normalize footprint to centroid
          const footprint: [number, number][] = points.map(p => [p.x - cx, p.z - cz]);

          addObject({
            id,
            name: 'Custom Land',
            type: 'terrain',
            position: [cx, 0, cz],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            dimensions: {
              width: w,
              height: 0,
              depth: d,
            },
            material: {
              name: 'Terrain_Ground',
              color: '#3a5a3a', // slightly distinct color for custom land
            },
            footprint,
            visible: true,
            locked: false, // Custom land is movable by default
          });
          requestSceneFocus([cx, 0, cz], Math.max(w, d, 18));
        }
        
        // Reset and exit mode
        setPoints([]);
        setCursorPos(null);
        setToolMode('select');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, points, addObject, requestSceneFocus, setToolMode]);

  const handleClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    if (!isActive) return;
    e.stopPropagation();
    const p = e.point.clone().setY(0);
    
    // If clicking close to the first point and we have at least 3 points, close it
    if (points.length >= 3 && p.distanceTo(points[0]) < 2) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      return;
    }

    setPoints((prev) => [...prev, p]);
  }, [isActive, points]);

  const handlePointerMove = useCallback((e: ThreeEvent<PointerEvent>) => {
    if (!isActive) return;
    setCursorPos(e.point.clone().setY(0.1));
  }, [isActive]);

  if (!isActive) return null;

  // The lines to draw
  const linePoints = [...points];
  if (cursorPos && points.length > 0) {
    linePoints.push(cursorPos);
  }

  return (
    <group>
      {/* Invisible plane to catch clicks over the entire scene */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        onClick={handleClick}
        onPointerMove={handlePointerMove}
        visible={false}
      >
        <planeGeometry args={[10000, 10000]} />
      </mesh>

      {/* Render the growing line */}
      {linePoints.length > 1 && (
        <Line
          points={linePoints.map(p => [p.x, 0.2, p.z])}
          color="#8aca8a"
          lineWidth={3}
          dashed={false}
        />
      )}

      {/* Render the points as small spheres */}
      {points.map((p, i) => (
        <mesh key={i} position={[p.x, 0.2, p.z]}>
          <sphereGeometry args={[0.3, 16, 16]} />
          <meshBasicMaterial color={i === 0 ? '#ff8a8a' : '#8aca8a'} />
        </mesh>
      ))}

      {/* Floating help text positioned at the midpoint of the active line segment */}
      {points.length > 0 && cursorPos && (
        <group position={[
          (points[points.length - 1].x + cursorPos.x) / 2, 
          0.5, 
          (points[points.length - 1].z + cursorPos.z) / 2
        ]}>
          <Html center style={{ pointerEvents: 'none', whiteSpace: 'nowrap' }}>
            <div className="bg-black/60 backdrop-blur-md px-[10px] py-[4px] rounded border border-white/10 shadow-lg font-mono text-primary text-[13px] font-semibold translate-y-[-20px]">
              {points[points.length - 1].distanceTo(cursorPos).toFixed(1)}m
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}
