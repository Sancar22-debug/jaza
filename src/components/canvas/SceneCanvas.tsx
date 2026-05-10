import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Environment } from '@react-three/drei';
import { Suspense, useMemo, useEffect } from 'react';
import * as THREE from 'three';
import SceneObjects from './SceneObjects';
import { useUIStore } from '../../store/useUIStore';
import LandDrawingTool from './LandDrawingTool';

function SceneLighting() {
  const environmentPreset = useUIStore((s) => s.environmentPreset);
  const isExterior = environmentPreset === 'exterior';

  return (
    <>
      <ambientLight intensity={isExterior ? 0.6 : 0.9} color={isExterior ? '#ffffff' : '#ffeedd'} />
      <directionalLight
        position={[50, 80, 30]}
        intensity={isExterior ? 1.2 : 0.6}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-far={200}
        shadow-camera-left={-100}
        shadow-camera-right={100}
        shadow-camera-top={100}
        shadow-camera-bottom={-100}
      />
      <directionalLight
        position={[-30, 40, -20]}
        intensity={isExterior ? 0.4 : 0.3}
        color={isExterior ? '#adc6ff' : '#ffddaa'}
      />
      <hemisphereLight
        args={[
          isExterior ? '#b1c8ff' : '#ffddbb',
          '#1a1a2e',
          isExterior ? 0.4 : 0.5,
        ]}
      />
    </>
  );
}

/**
 * Stable texture-based grid that doesn't shimmer or shake.
 * Uses a canvas-generated repeating texture on a flat plane.
 */
function StableGrid() {
  const showGrid = useUIStore((s) => s.showGrid);

  const gridTexture = useMemo(() => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Fill with transparent
    ctx.clearRect(0, 0, size, size);

    // Section lines (every 10 cells = every full tile since we map 10m to one tile)
    ctx.strokeStyle = 'rgba(120, 120, 180, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Outer border = section line
    ctx.rect(0, 0, size, size);
    ctx.stroke();

    // Cell lines (subdivisions within the tile)
    const cellCount = 5; // 5 subdivisions per section
    const cellSize = size / cellCount;
    ctx.strokeStyle = 'rgba(80, 80, 130, 0.55)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < cellCount; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cellSize, 0);
      ctx.lineTo(i * cellSize, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cellSize);
      ctx.lineTo(size, i * cellSize);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.anisotropy = 16;

    // Each tile = 10 meters, repeat 60 times = 600m total grid
    const repeat = 60;
    texture.repeat.set(repeat, repeat);

    return texture;
  }, []);

  if (!showGrid) return null;

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
      <planeGeometry args={[600, 600]} />
      <meshBasicMaterial
        map={gridTexture}
        transparent
        opacity={0.8}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

/**
 * Axis lines at center for orientation reference
 */
function AxisIndicator() {
  const xLine = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-300, 0.01, 0, 300, 0.01, 0], 3));
    const mat = new THREE.LineBasicMaterial({ color: '#5a3a3a', transparent: true, opacity: 0.5 });
    return new THREE.Line(geo, mat);
  }, []);

  const zLine = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.01, -300, 0, 0.01, 300], 3));
    const mat = new THREE.LineBasicMaterial({ color: '#3a3a5a', transparent: true, opacity: 0.5 });
    return new THREE.Line(geo, mat);
  }, []);

  return (
    <group>
      <primitive object={xLine} />
      <primitive object={zLine} />
    </group>
  );
}

function BackgroundColor() {
  const environmentPreset = useUIStore((s) => s.environmentPreset);
  const isExterior = environmentPreset === 'exterior';
  const { gl } = useThree();

  useEffect(() => {
    gl.setClearColor(isExterior ? '#101018' : '#0d0d12');
  }, [isExterior, gl]);

  return <color attach="background" args={[isExterior ? '#101018' : '#0d0d12']} />;
}

export default function SceneCanvas() {
  const environmentPreset = useUIStore((s) => s.environmentPreset);
  const isExterior = environmentPreset === 'exterior';

  return (
    <div className="absolute inset-0 z-0">
      <Canvas
        shadows
        camera={{
          position: [60, 45, 60],
          fov: 50,
          near: 0.5,
          far: 5000,
        }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        }}
      >
        <Suspense fallback={null}>
          <BackgroundColor />

          <SceneLighting />
          <StableGrid />
          <AxisIndicator />

          <Environment
            preset={isExterior ? 'city' : 'apartment'}
            background={false}
            environmentIntensity={isExterior ? 0.5 : 0.7}
          />

          <SceneObjects />
          <LandDrawingTool />

          <OrbitControls
            makeDefault
            enableDamping
            dampingFactor={0.1}
            rotateSpeed={0.8}
            panSpeed={1}
            zoomSpeed={1.2}
            minDistance={5}
            maxDistance={1000}
            maxPolarAngle={Math.PI * 0.85}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}
