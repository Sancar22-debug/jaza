/**
 * Placement Preview Renderer — Ghost Visualization System
 * ==========================================================
 * Renders proposed AI placements as translucent wireframe ghosts
 * before the user commits them to the actual scene.
 *
 * Visual language:
 * - Valid placements: green-tinted translucent wireframe
 * - Invalid placements: red-tinted translucent wireframe
 * - Selected for review: brighter emissive pulse
 */

import * as THREE from 'three';
import { useAIChatStore } from '../../store/useAIChatStore';

function PreviewShape({
  name,
  position,
  dimensions,
  rotation,
  scale,
  valid,
  isHovered,
}: {
  name: string;
  position: [number, number, number];
  dimensions: { width: number; height: number; depth: number };
  rotation: [number, number, number];
  scale: [number, number, number];
  valid: boolean;
  isHovered: boolean;
}) {
  const color = valid ? (isHovered ? '#44ff88' : '#33cc66') : '#ff4444';
  const opacity = isHovered ? 0.5 : 0.35;
  const tType = name.toLowerCase();

  const isFence = tType.includes('fence') || tType.includes('railing') || tType.includes('wall');
  const isTree = tType.includes('tree') || tType.includes('palm') || tType.includes('oak') || tType.includes('pine');
  const isPool = tType.includes('pool') || tType.includes('swimming');

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {isFence ? (
        <group>
          {/* Post and rail silhouette */}
          <mesh position={[-dimensions.width / 2 + 0.1, dimensions.height / 2, 0]}>
            <boxGeometry args={[0.2, dimensions.height, dimensions.depth]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} wireframe />
          </mesh>
          <mesh position={[dimensions.width / 2 - 0.1, dimensions.height / 2, 0]}>
            <boxGeometry args={[0.2, dimensions.height, dimensions.depth]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} wireframe />
          </mesh>
          <mesh position={[0, dimensions.height * 0.8, 0]}>
            <boxGeometry args={[dimensions.width, 0.1, dimensions.depth]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} wireframe />
          </mesh>
        </group>
      ) : isTree ? (
        <group>
          {/* Trunk and crown silhouette */}
          <mesh position={[0, dimensions.height * 0.2, 0]}>
            <cylinderGeometry args={[dimensions.width * 0.1, dimensions.width * 0.1, dimensions.height * 0.4]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} wireframe />
          </mesh>
          <mesh position={[0, dimensions.height * 0.6, 0]}>
            <sphereGeometry args={[Math.min(dimensions.width, dimensions.depth) / 2, 8, 8]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} wireframe />
          </mesh>
        </group>
      ) : isPool ? (
        <group>
          {/* Pool surface silhouette */}
          <mesh position={[0, 0.05, 0]}>
            <boxGeometry args={[dimensions.width, 0.1, dimensions.depth]} />
            <meshBasicMaterial color={color} transparent opacity={opacity} wireframe />
          </mesh>
          <mesh position={[0, 0.1, 0]}>
            <planeGeometry args={[dimensions.width * 0.9, dimensions.depth * 0.9]} />
            <meshBasicMaterial color="#40b0e0" transparent opacity={opacity} />
          </mesh>
        </group>
      ) : (
        <group>
          {/* Default box silhouette */}
          <lineSegments>
            <edgesGeometry args={[new THREE.BoxGeometry(dimensions.width, dimensions.height, dimensions.depth)]} />
            <lineBasicMaterial color={color} transparent opacity={isHovered ? 0.9 : 0.6} />
          </lineSegments>
          <mesh>
            <boxGeometry args={[dimensions.width, dimensions.height, dimensions.depth]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={opacity}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      {/* Ground-level footprint shadow */}
      <mesh position={[0, -dimensions.height / 2 + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[dimensions.width * scale[0], dimensions.depth * scale[2]]} />
        <meshBasicMaterial
          color={valid ? '#22aa44' : '#aa2222'}
          transparent
          opacity={0.15}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

function PreviewLabel({
  position,
  name,
  valid,
}: {
  position: [number, number, number];
  name: string;
  valid: boolean;
}) {
  // Simple label rendered as a small floating tag above the object
  return (
    <group position={[position[0], position[1] + 2, position[2]]}>
      <mesh>
        <planeGeometry args={[name.length * 0.15 + 0.3, 0.4]} />
        <meshBasicMaterial
          color={valid ? '#1a3a2a' : '#3a1a1a'}
          transparent
          opacity={0.8}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export default function PlacementPreviewRenderer() {
  const preview = useAIChatStore((s) => s.placementPreview);

  if (!preview || preview.state === 'hidden' || preview.state === 'rejected') return null;

  const isCommitting = preview.state === 'committing' || preview.state === 'committed';

  return (
    <group>
      {preview.elements.map((el) => (
        <group key={el.id}>
          <PreviewShape
            name={el.name}
            position={el.position}
            dimensions={el.dimensions}
            rotation={el.rotation}
            scale={el.scale}
            valid={el.valid}
            isHovered={false}
          />
          <PreviewLabel
            position={el.position}
            name={el.name}
            valid={el.valid}
          />
        </group>
      ))}

      {/* Status banner at scene center */}
      {isCommitting && (
        <mesh position={[0, 8, 0]}>
          <planeGeometry args={[6, 0.8]} />
          <meshBasicMaterial color="#2a4a6a" transparent opacity={0.7} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
