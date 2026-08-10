import { Canvas, useThree, type RootState } from '@react-three/fiber';
import { OrbitControls, Environment } from '@react-three/drei';
import { Suspense, useMemo, useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import * as THREE from 'three';
import SceneObjects from './SceneObjects';
import { useUIStore } from '../../store/useUIStore';
import LandDrawingTool from './LandDrawingTool';
import PlacementPreviewRenderer from './PlacementPreviewRenderer';
import SceneExportController from './SceneExportController';
import ViewportNavigationController from './ViewportNavigationController';

type OrbitControlsInstance = ComponentRef<typeof OrbitControls>;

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
  const params: LightingParams = {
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
  const backgroundColor = useUIStore((s) => s.sceneEnvironment.backgroundColor);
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
          background: backgroundColor,
          ground: '#060810',
          groundEmissive: '#060810',
          gridBg: 'rgba(0, 0, 0, 0)',
          gridMain: 'rgba(85, 100, 130, 0.5)',
          gridSub: 'rgba(60, 75, 95, 0.22)',
        };
      case 'interior':
        return {
          background: backgroundColor,
          ground: '#090b12',
          groundEmissive: '#090b12',
          gridBg: 'rgba(0, 0, 0, 0)',
          gridMain: 'rgba(90, 105, 130, 0.5)',
          gridSub: 'rgba(65, 80, 100, 0.22)',
        };
      case 'twilight':
        return {
          background: backgroundColor,
          ground: '#1a1028',
          groundEmissive: '#1a1028',
          gridBg: 'rgba(0, 0, 0, 0)',
          gridMain: 'rgba(145, 125, 175, 0.5)',
          gridSub: 'rgba(105, 90, 130, 0.22)',
        };
      case 'sunny-day':
      default:
        return {
          background: backgroundColor,
          ground: '#b8c5d6',
          groundEmissive: '#8facd6',
          gridBg: 'rgba(0, 0, 0, 0)',
          gridMain: 'rgba(40, 55, 75, 0.7)',
          gridSub: 'rgba(40, 55, 75, 0.25)',
        };
    }
  }, [backgroundColor, themeMode]);

  return { colors, isExterior, isNight, isTwilight };
}

function SceneLighting() {
  const environmentPreset = useUIStore((s) => s.environmentPreset);
  const envSettings = useUIStore((s) => s.environmentalSettings);
  const isExterior = environmentPreset === 'exterior';
  const sceneEnvironment = useUIStore((s) => s.sceneEnvironment);

  const lights = useMemo(() => {
    if (envSettings?.timeOfDay) {
      return getLightingFromSettings(envSettings.timeOfDay, envSettings.lightingVibe || '', isExterior);
    }
    return getLightingFromSettings('', '', isExterior);
  }, [envSettings, isExterior]);

  const ambientIntensity = lights.ambientIntensity * sceneEnvironment.ambientIntensity;
  const sunIntensity = lights.sunIntensity * sceneEnvironment.sunIntensity;

  return (
    <>
      <ambientLight intensity={ambientIntensity} color={lights.ambientColor} />
      <directionalLight
        position={lights.sunPosition}
        intensity={sunIntensity}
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
  const { colors } = useSceneTheme();
  const fogDensity = useUIStore((s) => s.sceneEnvironment.fogDensity);

  return (
    <>
      <color attach="background" args={[colors.background]} />
      <fogExp2 attach="fog" args={[colors.background, fogDensity]} />
    </>
  );
}

function configureRenderer(renderer: THREE.WebGLRenderer, exposure: number): void {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

function configureViewportCanvas(state: RootState): void {
  state.gl.domElement.tabIndex = 0;
  state.gl.domElement.setAttribute(
    'aria-label',
    '3D scene viewport. Use W A S D to move, Q and E for elevation, and Shift for faster movement.',
  );
}

function RendererSettings() {
  const exposure = useUIStore((s) => s.sceneEnvironment.exposure);
  const { gl } = useThree();

  useEffect(() => {
    configureRenderer(gl, exposure);
  }, [exposure, gl]);

  return null;
}

function SceneCameraController({ controlsRef }: { controlsRef: RefObject<OrbitControlsInstance | null> }) {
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
  const sceneEnvironment = useUIStore((s) => s.sceneEnvironment);
  const controlsRef = useRef<OrbitControlsInstance>(null);

  return (
    <div className="absolute inset-0 z-0">
      <Canvas
        onCreated={configureViewportCanvas}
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
          <RendererSettings />
          <SceneLighting />
          <GroundPlane />
          <StableGrid />
          <AxisIndicator />
          <PlacementPreviewRenderer />
          <SceneCameraController controlsRef={controlsRef} />
          <ViewportNavigationController controlsRef={controlsRef} />
          <SceneExportController />

          <Suspense fallback={null}>
            {sceneEnvironment.hdriUrl ? (
              <Environment
                files={sceneEnvironment.hdriUrl}
                background={sceneEnvironment.showHdriBackground}
                environmentIntensity={sceneEnvironment.environmentIntensity}
              />
            ) : (
              <Environment
                preset={isExterior ? 'park' : 'apartment'}
                background={false}
                environmentIntensity={sceneEnvironment.environmentIntensity}
              />
            )}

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
