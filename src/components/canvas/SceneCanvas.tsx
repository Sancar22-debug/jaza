import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Environment } from '@react-three/drei';
import { Suspense, useMemo, useEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import SceneObjects from './SceneObjects';
import { useUIStore } from '../../store/useUIStore';
import LandDrawingTool from './LandDrawingTool';
import PlacementPreviewRenderer from './PlacementPreviewRenderer';

interface LightingParams {
  ambientIntensity: number;
  ambientColor: string;
  sunIntensity: number;
  sunColor: string;
  fillIntensity: number;
  fillColor: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunPosition: [number, number, number];
}

function getLightingFromSettings(timeOfDay: string, lightingVibe: string, isExterior: boolean): LightingParams {
  const tod = timeOfDay.toLowerCase();
  const vibe = lightingVibe.toLowerCase();

  // Base presets by time of day — default is a beautiful sunny day
  let params: LightingParams = {
    ambientIntensity: isExterior ? 0.75 : 0.9,
    ambientColor: isExterior ? '#eef2ff' : '#ffeedd',
    sunIntensity: isExterior ? 1.35 : 0.6,
    sunColor: isExterior ? '#fffdf5' : '#ffe0c0',
    fillIntensity: isExterior ? 0.45 : 0.3,
    fillColor: isExterior ? '#d2e4ff' : '#ffddaa',
    hemiSky: isExterior ? '#a5c4f7' : '#ffddbb',
    hemiGround: isExterior ? '#6d819c' : '#1a1a2e',
    hemiIntensity: isExterior ? 0.6 : 0.5,
    sunPosition: [60, 80, 40],
  };

  if (tod.includes('sunrise')) {
    params.sunColor = '#ffaa77';
    params.ambientColor = '#ffddcc';
    params.fillColor = '#ff8866';
    params.hemiSky = '#ffccaa';
    params.sunPosition = [60, 20, 40];
    params.sunIntensity = 1.0;
  } else if (tod.includes('sunset') || tod.includes('dusk')) {
    params.sunColor = '#ff6633';
    params.ambientColor = '#ffccaa';
    params.fillColor = '#ff5533';
    params.hemiSky = '#ff9966';
    params.sunPosition = [-60, 15, -40];
    params.sunIntensity = 0.9;
  } else if (tod.includes('night') || tod.includes('midnight')) {
    params.sunColor = '#6677ff';
    params.ambientColor = '#222244';
    params.ambientIntensity = 0.25;
    params.fillColor = '#4455aa';
    params.fillIntensity = 0.15;
    params.hemiSky = '#112233';
    params.hemiIntensity = 0.2;
    params.sunPosition = [30, 60, -30];
    params.sunIntensity = 0.3;
  } else if (tod.includes('twilight')) {
    params.sunColor = '#aa77ff';
    params.ambientColor = '#443355';
    params.fillColor = '#8866cc';
    params.hemiSky = '#6644aa';
    params.sunPosition = [-40, 30, -50];
    params.sunIntensity = 0.5;
  }

  // Apply vibe overrides
  if (vibe.includes('warm')) {
    params.ambientColor = blendColors(params.ambientColor, '#ffddaa', 0.3);
    params.fillColor = blendColors(params.fillColor, '#ffaa66', 0.3);
  }
  if (vibe.includes('cool') || vibe.includes('modern')) {
    params.ambientColor = blendColors(params.ambientColor, '#aaccff', 0.3);
    params.fillColor = blendColors(params.fillColor, '#88bbff', 0.3);
  }
  if (vibe.includes('moody') || vibe.includes('dramatic')) {
    params.ambientIntensity *= 0.6;
    params.sunIntensity *= 1.3;
  }
  if (vibe.includes('bright') || vibe.includes('airy')) {
    params.ambientIntensity *= 1.3;
    params.sunIntensity *= 1.1;
  }
  if (vibe.includes('cozy') || vibe.includes('intimate')) {
    params.ambientIntensity *= 0.8;
    params.sunIntensity *= 0.8;
    params.ambientColor = blendColors(params.ambientColor, '#ffcc88', 0.4);
  }
  if (vibe.includes('cinematic')) {
    params.sunIntensity *= 1.2;
    params.fillIntensity *= 0.7;
  }

  return params;
}

function blendColors(base: string, overlay: string, factor: number): string {
  const b = new THREE.Color(base);
  const o = new THREE.Color(overlay);
  b.lerp(o, factor);
  return `#${b.getHexString()}`;
}

function useSceneTheme() {
  const environmentPreset = useUIStore((s) => s.environmentPreset);
  const envSettings = useUIStore((s) => s.environmentalSettings);
  const isExterior = environmentPreset === 'exterior';
  const tod = (envSettings?.timeOfDay || '').toLowerCase();
  const isNight = tod.includes('night') || tod.includes('midnight');
  const isTwilight = tod.includes('twilight') || tod.includes('dusk') || tod.includes('sunset');

  const themeMode = useMemo((): 'night' | 'twilight' | 'interior' | 'sunny-day' => {
    if (!isExterior) return 'interior';
    if (isNight) return 'night';
    if (isTwilight) return 'twilight';
    return 'sunny-day';
  }, [isExterior, isNight, isTwilight]);

  const colors = useMemo(() => {
    switch (themeMode) {
      case 'night':
        return {
          background: '#060810',
          ground: '#060810',
          groundEmissive: '#060810',
          gridBg: 'rgba(0, 0, 0, 0)',
          gridMain: 'rgba(85, 100, 130, 0.5)',
          gridSub: 'rgba(60, 75, 95, 0.22)',
        };
      case 'interior':
        return {
          background: '#090b12',
          ground: '#090b12',
          groundEmissive: '#090b12',
          gridBg: 'rgba(0, 0, 0, 0)',
          gridMain: 'rgba(90, 105, 130, 0.5)',
          gridSub: 'rgba(65, 80, 100, 0.22)',
        };
      case 'twilight':
        return {
          background: '#1a1028',
          ground: '#1a1028',
          groundEmissive: '#1a1028',
          gridBg: 'rgba(0, 0, 0, 0)',
          gridMain: 'rgba(145, 125, 175, 0.5)',
          gridSub: 'rgba(105, 90, 130, 0.22)',
        };
      case 'sunny-day':
      default:
        return {
          background: '#a9c8f0',
          ground: '#b8c5d6',
          groundEmissive: '#8facd6',
          gridBg: 'rgba(0, 0, 0, 0)',
          gridMain: 'rgba(40, 55, 75, 0.7)',
          gridSub: 'rgba(40, 55, 75, 0.25)',
        };
    }
  }, [themeMode]);

  return { colors, isExterior, isNight, isTwilight };
}

function SceneLighting() {
  const environmentPreset = useUIStore((s) => s.environmentPreset);
  const envSettings = useUIStore((s) => s.environmentalSettings);
  const isExterior = environmentPreset === 'exterior';

  const lights = useMemo(() => {
    if (envSettings?.timeOfDay) {
      return getLightingFromSettings(envSettings.timeOfDay, envSettings.lightingVibe || '', isExterior);
    }
    return getLightingFromSettings('', '', isExterior);
  }, [envSettings, isExterior]);

  return (
    <>
      <ambientLight intensity={lights.ambientIntensity} color={lights.ambientColor} />
      <directionalLight
        position={lights.sunPosition}
        intensity={lights.sunIntensity}
        color={lights.sunColor}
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
        intensity={lights.fillIntensity}
        color={lights.fillColor}
      />
      <hemisphereLight
        args={[
          lights.hemiSky,
          lights.hemiGround,
          lights.hemiIntensity,
        ]}
      />
    </>
  );
}

function StableGrid() {
  const showGrid = useUIStore((s) => s.showGrid);
  const { colors } = useSceneTheme();

  const gridTexture = useMemo(() => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = colors.gridBg;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = colors.gridMain;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
    ctx.stroke();

    const cellCount = 5;
    const cellSize = size / cellCount;
    ctx.strokeStyle = colors.gridSub;
    ctx.lineWidth = 1;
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

    const repeat = 800;
    texture.repeat.set(repeat, repeat);

    return texture;
  }, [colors.gridBg, colors.gridMain, colors.gridSub]);

  if (!showGrid) return null;

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
      <planeGeometry args={[8000, 8000]} />
      <meshBasicMaterial
        map={gridTexture}
        transparent
        opacity={0.9}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

/**
 * Fallback ground plane beneath the grid so the canvas is never pure black.
 * Provides a dark but visible working surface even with no terrain.
 */
function GroundPlane() {
  const { colors } = useSceneTheme();

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
      <planeGeometry args={[10000, 10000]} />
      <meshStandardMaterial
        color={colors.ground}
        emissive={colors.groundEmissive}
        emissiveIntensity={0.02}
        roughness={0.95}
        metalness={0.01}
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
    const mat = new THREE.LineBasicMaterial({ color: '#ff6b6b', transparent: true, opacity: 0.35 });
    return new THREE.Line(geo, mat);
  }, []);

  const zLine = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.01, -300, 0, 0.01, 300], 3));
    const mat = new THREE.LineBasicMaterial({ color: '#4dabf7', transparent: true, opacity: 0.35 });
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
  const { colors, isExterior, isNight } = useSceneTheme();
  const { gl, scene } = useThree();

  useEffect(() => {
    const background = colors.background;
    gl.setClearColor(background);
    scene.fog = new THREE.FogExp2(background, (isExterior && !isNight) ? 0.00015 : 0.0007);
    return () => {
      scene.fog = null;
    };
  }, [colors.background, isExterior, isNight, gl, scene]);

  return <color attach="background" args={[colors.background]} />;
}

function SceneCameraController({ controlsRef }: { controlsRef: RefObject<any> }) {
  const focusRequest = useUIStore((s) => s.sceneFocusRequest);
  const clearSceneFocusRequest = useUIStore((s) => s.clearSceneFocusRequest);
  const { camera } = useThree();

  useEffect(() => {
    if (!focusRequest) return;

    const controls = controlsRef.current;
    const target = new THREE.Vector3(...focusRequest.center);
    const radius = Math.max(focusRequest.radius, 8);

    if (controls?.target) {
      controls.target.copy(target);
      controls.update();
    }

    camera.position.set(
      target.x + radius * 1.2,
      target.y + radius * 0.9,
      target.z + radius * 1.2
    );
    camera.lookAt(target);
    clearSceneFocusRequest();
  }, [camera, clearSceneFocusRequest, controlsRef, focusRequest]);

  return null;
}

export default function SceneCanvas() {
  const environmentPreset = useUIStore((s) => s.environmentPreset);
  const isExterior = environmentPreset === 'exterior';
  const controlsRef = useRef<any>(null);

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
            <BackgroundColor />
          <SceneLighting />
          <GroundPlane />
          <StableGrid />
          <AxisIndicator />
          <PlacementPreviewRenderer />
          <SceneCameraController controlsRef={controlsRef} />

          <Suspense fallback={null}>
            <Environment
              preset={isExterior ? 'park' : 'apartment'}
              background={false}
              environmentIntensity={isExterior ? 0.9 : 0.7}
            />

            <SceneObjects />
            <LandDrawingTool />
          </Suspense>

          <OrbitControls
            ref={controlsRef}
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
      </Canvas>
    </div>
  );
}
