import { useRef, useMemo } from 'react';
import * as THREE from 'three';
import { useSceneStore } from '../../store/useSceneStore';
import type { SceneObject } from '../../types/scene';
import type { ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';

interface HumanScaleFigureProps {
  object: SceneObject;
  isSelected: boolean;
  objRef?: (node: THREE.Object3D | null) => void;
}

/**
 * Procedural 3D human figure for architectural scale reference.
 * Total height: 1.75 meters (average human).
 * Built from simple geometric primitives with a clean silhouette.
 *
 * Body proportions (approximate anatomical ratios):
 *   Head:    0.23m diameter sphere at top
 *   Neck:    0.04m
 *   Torso:   0.55m tall
 *   Arms:    0.65m each (slightly outward)
 *   Legs:    0.85m each (from hip to ground)
 *   Shoes:   0.04m
 */
export default function HumanScaleFigure({ object, isSelected, objRef }: HumanScaleFigureProps) {
  const groupRef = useRef<THREE.Group>(null);
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleSelection = useSceneStore((s) => s.toggleSelection);
  const openContextMenu = useSceneStore((s) => s.openContextMenu);

  // Colors
  const skinColor = '#d4a574';
  const hairColor = '#3a2820';
  const shirtColor = '#4a6fa5';
  const pantsColor = '#2d3436';
  const shoeColor = '#1a1a1a';
  const accentColor = isSelected ? '#6ec6ff' : '#3d5a80';

  // Selection glow
  const emissiveColor = isSelected ? '#2a5a9a' : '#000000';
  const emissiveIntensity = isSelected ? 0.35 : 0;

  // Height measurement line points
  const heightLineGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    // Vertical line from ground to top of head
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      0.35, 0, 0,
      0.35, 1.75, 0,
    ], 3));
    return geo;
  }, []);

  // Tick marks at top and bottom
  const tickTopGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      0.30, 1.75, 0,
      0.40, 1.75, 0,
    ], 3));
    return geo;
  }, []);

  const tickBotGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      0.30, 0, 0,
      0.40, 0, 0,
    ], 3));
    return geo;
  }, []);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.shiftKey) {
      toggleSelection(object.id);
    } else {
      selectObject(object.id);
    }
  };

  const handleContextMenu = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const nativeEvent = e.nativeEvent || (e as unknown as { originalEvent: MouseEvent }).originalEvent;
    if (nativeEvent) {
      openContextMenu(nativeEvent.clientX, nativeEvent.clientY, object.id);
    }
  };

  const lineMat = useMemo(() => new THREE.LineBasicMaterial({
    color: '#adc6ff',
    transparent: true,
    opacity: 0.7,
  }), []);

  return (
    <group
      userData={{ sceneObjectId: object.id }}
      ref={(node) => {
        (groupRef as any).current = node;
        objRef?.(node);
      }}
      position={object.position}
      rotation={object.rotation}
      scale={object.scale}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
    >
      {/* ─── SHOES ─── */}
      {/* Left shoe */}
      <mesh position={[-0.09, 0.02, 0.02]} castShadow>
        <boxGeometry args={[0.10, 0.04, 0.18]} />
        <meshStandardMaterial
          color={shoeColor}
          roughness={0.7}
          metalness={0.2}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
      {/* Right shoe */}
      <mesh position={[0.09, 0.02, 0.02]} castShadow>
        <boxGeometry args={[0.10, 0.04, 0.18]} />
        <meshStandardMaterial
          color={shoeColor}
          roughness={0.7}
          metalness={0.2}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>

      {/* ─── LEGS ─── */}
      {/* Left leg */}
      <mesh position={[-0.09, 0.465, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.05, 0.85, 8]} />
        <meshStandardMaterial
          color={pantsColor}
          roughness={0.8}
          metalness={0.05}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
      {/* Right leg */}
      <mesh position={[0.09, 0.465, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.05, 0.85, 8]} />
        <meshStandardMaterial
          color={pantsColor}
          roughness={0.8}
          metalness={0.05}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>

      {/* ─── TORSO ─── */}
      {/* Lower torso / hips */}
      <mesh position={[0, 0.93, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.12, 0.10, 8]} />
        <meshStandardMaterial
          color={pantsColor}
          roughness={0.8}
          metalness={0.05}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
      {/* Main torso */}
      <mesh position={[0, 1.22, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.14, 0.50, 8]} />
        <meshStandardMaterial
          color={shirtColor}
          roughness={0.7}
          metalness={0.1}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
      {/* Shoulders */}
      <mesh position={[0, 1.47, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.16, 0.06, 8]} />
        <meshStandardMaterial
          color={shirtColor}
          roughness={0.7}
          metalness={0.1}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>

      {/* ─── ARMS ─── */}
      {/* Left arm */}
      <group position={[-0.22, 1.38, 0]} rotation={[0, 0, 0.12]}>
        {/* Upper arm */}
        <mesh position={[0, -0.15, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 0.30, 8]} />
          <meshStandardMaterial
            color={shirtColor}
            roughness={0.7}
            metalness={0.1}
            emissive={emissiveColor}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>
        {/* Forearm */}
        <mesh position={[0, -0.43, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.03, 0.28, 8]} />
          <meshStandardMaterial
            color={skinColor}
            roughness={0.9}
            metalness={0}
            emissive={emissiveColor}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>
        {/* Hand */}
        <mesh position={[0, -0.59, 0]} castShadow>
          <sphereGeometry args={[0.035, 8, 8]} />
          <meshStandardMaterial
            color={skinColor}
            roughness={0.9}
            metalness={0}
            emissive={emissiveColor}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>
      </group>
      {/* Right arm */}
      <group position={[0.22, 1.38, 0]} rotation={[0, 0, -0.12]}>
        {/* Upper arm */}
        <mesh position={[0, -0.15, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 0.30, 8]} />
          <meshStandardMaterial
            color={shirtColor}
            roughness={0.7}
            metalness={0.1}
            emissive={emissiveColor}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>
        {/* Forearm */}
        <mesh position={[0, -0.43, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.03, 0.28, 8]} />
          <meshStandardMaterial
            color={skinColor}
            roughness={0.9}
            metalness={0}
            emissive={emissiveColor}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>
        {/* Hand */}
        <mesh position={[0, -0.59, 0]} castShadow>
          <sphereGeometry args={[0.035, 8, 8]} />
          <meshStandardMaterial
            color={skinColor}
            roughness={0.9}
            metalness={0}
            emissive={emissiveColor}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>
      </group>

      {/* ─── NECK ─── */}
      <mesh position={[0, 1.52, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.05, 0.06, 8]} />
        <meshStandardMaterial
          color={skinColor}
          roughness={0.9}
          metalness={0}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>

      {/* ─── HEAD ─── */}
      <mesh position={[0, 1.65, 0]} castShadow>
        <sphereGeometry args={[0.115, 16, 16]} />
        <meshStandardMaterial
          color={skinColor}
          roughness={0.85}
          metalness={0}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
      {/* Hair */}
      <mesh position={[0, 1.71, -0.01]} castShadow>
        <sphereGeometry args={[0.12, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
        <meshStandardMaterial
          color={hairColor}
          roughness={0.9}
          metalness={0.05}
          emissive={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>

      {/* ─── HEIGHT MEASUREMENT INDICATOR ─── */}
      <primitive object={new THREE.Line(heightLineGeo, lineMat)} />
      <primitive object={new THREE.Line(tickTopGeo, lineMat)} />
      <primitive object={new THREE.Line(tickBotGeo, lineMat)} />

      {/* Height label using drei Html for always-facing text */}
      <Html
        position={[0.55, 0.875, 0]}
        center
        style={{
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      >
        <div style={{
          fontFamily: "'Geist', 'Inter', sans-serif",
          fontSize: '10px',
          fontWeight: 600,
          color: '#adc6ff',
          background: 'rgba(19, 19, 19, 0.75)',
          backdropFilter: 'blur(8px)',
          padding: '2px 6px',
          borderRadius: '4px',
          border: '1px solid rgba(173, 198, 255, 0.2)',
          whiteSpace: 'nowrap',
          letterSpacing: '0.5px',
        }}>
          1.75 m
        </div>
      </Html>

      {/* Selection outline wireframe */}
      {isSelected && (
        <mesh position={[0, 0.875, 0]}>
          <boxGeometry args={[0.5, 1.75, 0.3]} />
          <meshBasicMaterial
            color={accentColor}
            wireframe
            transparent
            opacity={0.25}
          />
        </mesh>
      )}

      {/* Ground shadow disc */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
        <circleGeometry args={[0.25, 16]} />
        <meshBasicMaterial
          color="#000000"
          transparent
          opacity={0.15}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
