import { useCallback, useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { useSceneStore } from '../../store/useSceneStore';
import type { SceneObject } from '../../types/scene';
import { ProceduralObjectRenderer } from './ProceduralObjectRenderer';

interface ModelRendererProps {
  object: SceneObject;
  isSelected: boolean;
  objRef?: (node: THREE.Object3D | null) => void;
}

interface LoadedModel {
  url: string;
  root: THREE.Object3D;
}

interface LoadedTexture {
  url: string;
  texture: THREE.Texture;
}

type ImportFormat = 'glb' | 'gltf' | 'obj' | 'fbx';

function disposeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry?.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) material.dispose();
  });
}

function cloneOwnedMaterials(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const source = Array.isArray(child.material) ? child.material : [child.material];
    const owned = source.map((material) => {
      const clone = material.clone();
      const surface = clone as THREE.MeshStandardMaterial;
      clone.userData.jazaBaseColor = 'color' in surface ? surface.color.clone() : null;
      clone.userData.jazaBaseMap = 'map' in surface ? surface.map : null;
      return clone;
    });
    child.material = Array.isArray(child.material) ? owned : owned[0];
    child.castShadow = true;
    child.receiveShadow = true;
  });
}

async function loadModel(url: string, format: ImportFormat): Promise<THREE.Object3D> {
  if (format === 'obj') return new OBJLoader().loadAsync(url);
  if (format === 'fbx') return new FBXLoader().loadAsync(url);
  const gltf = await new GLTFLoader().loadAsync(url);
  return gltf.scene;
}

function inferFormat(modelUrl: string | undefined, explicit: unknown): ImportFormat {
  if (explicit === 'obj' || explicit === 'fbx' || explicit === 'gltf' || explicit === 'glb') return explicit;
  const path = modelUrl?.split(/[?#]/)[0].toLowerCase() ?? '';
  if (path.endsWith('.obj')) return 'obj';
  if (path.endsWith('.fbx')) return 'fbx';
  if (path.endsWith('.gltf')) return 'gltf';
  return 'glb';
}

export default function ModelRenderer({ object, isSelected, objRef }: ModelRendererProps) {
  const innerRef = useRef<THREE.Group>(null);
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleSelection = useSceneStore((s) => s.toggleSelection);
  const openContextMenu = useSceneStore((s) => s.openContextMenu);
  const scaleProgress = useRef(0);
  const [loaded, setLoaded] = useState<LoadedModel | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [loadedTexture, setLoadedTexture] = useState<LoadedTexture | null>(null);
  const sourceFormat = object.metadata?.sourceFormat;
  const importOffset = object.metadata?.importOffset;

  const setRefs = useCallback(
    (node: THREE.Group | null) => {
      innerRef.current = node;
      objRef?.(node);
    },
    [objRef]
  );

  useEffect(() => {
    if (!object.modelUrl) return;

    let cancelled = false;
    let ownedRoot: THREE.Object3D | null = null;
    const sourceUrl = object.modelUrl;

    loadModel(sourceUrl, inferFormat(sourceUrl, sourceFormat))
      .then((root) => {
        if (cancelled) {
          disposeObject(root);
          return;
        }
        cloneOwnedMaterials(root);
        if (Array.isArray(importOffset) && importOffset.length === 3) {
          root.position.set(Number(importOffset[0]), Number(importOffset[1]), Number(importOffset[2]));
        }
        ownedRoot = root;
        setFailedUrl(null);
        setLoaded({ url: sourceUrl, root });
        scaleProgress.current = 0;
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFailedUrl(sourceUrl);
        const message = error instanceof Error ? error.message : 'Unknown model load failure';
        console.error(`Model failed to load: ${sourceUrl}`, message);
      });

    return () => {
      cancelled = true;
      if (ownedRoot) disposeObject(ownedRoot);
    };
  }, [importOffset, object.modelUrl, sourceFormat]);

  useEffect(() => {
    const textureUrl = object.material.textureUrl;
    if (!textureUrl) return;

    let cancelled = false;
    let ownedTexture: THREE.Texture | null = null;
    new THREE.TextureLoader().load(
      textureUrl,
      (texture) => {
        if (cancelled) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        const [repeatX, repeatY] = object.material.textureRepeat ?? [1, 1];
        texture.repeat.set(repeatX, repeatY);
        ownedTexture = texture;
        setLoadedTexture({ url: textureUrl, texture });
      }
    );

    return () => {
      cancelled = true;
      ownedTexture?.dispose();
    };
  }, [object.material.textureRepeat, object.material.textureUrl]);

  const overrideTexture = loadedTexture && loadedTexture.url === object.material.textureUrl ? loadedTexture.texture : null;

  useEffect(() => {
    if (!loaded || loaded.url !== object.modelUrl) return;
    const tint = new THREE.Color(object.material.color);
    loaded.root.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        const surface = material as THREE.MeshStandardMaterial;
        const baseColor = material.userData.jazaBaseColor;
        if ('color' in surface && baseColor instanceof THREE.Color) {
          surface.color.copy(baseColor).multiply(tint);
        }
        if ('map' in surface) {
          surface.map = overrideTexture ?? material.userData.jazaBaseMap ?? null;
        }
        if (object.material.roughness !== undefined && 'roughness' in surface) {
          surface.roughness = object.material.roughness;
        }
        if (object.material.metalness !== undefined && 'metalness' in surface) {
          surface.metalness = object.material.metalness;
        }
        surface.transparent = (object.material.opacity ?? 1) < 1;
        surface.opacity = object.material.opacity ?? 1;
        surface.needsUpdate = true;
      }
    });
  }, [loaded, object.material, object.modelUrl, overrideTexture]);

  useFrame((_, delta) => {
    if (!innerRef.current) return;
    if (scaleProgress.current < 1) {
      scaleProgress.current = Math.min(1, scaleProgress.current + delta * 2);
      const progress = easeOutCubic(scaleProgress.current);
      innerRef.current.scale.set(
        Math.max(object.scale[0] * progress, 0.001),
        Math.max(object.scale[1] * progress, 0.001),
        Math.max(object.scale[2] * progress, 0.001)
      );
    } else {
      innerRef.current.scale.set(...object.scale);
    }
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.shiftKey) toggleSelection(object.id);
    else selectObject(object.id);
  };

  const handleContextMenu = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const nativeEvent = event.nativeEvent || (event as unknown as { originalEvent: MouseEvent }).originalEvent;
    if (nativeEvent) openContextMenu(nativeEvent.clientX, nativeEvent.clientY, object.id);
  };

  const model = loaded && loaded.url === object.modelUrl ? loaded.root : null;
  const hasError = failedUrl === object.modelUrl;

  return (
    <group
      ref={setRefs}
      userData={{ sceneObjectId: object.id }}
      position={object.position}
      rotation={object.rotation}
      scale={[0.001, 0.001, 0.001]}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
    >
      {model ? <primitive object={model} /> : (
        <ProceduralObjectRenderer object={object} isSelected={isSelected} isFallback={hasError} />
      )}
      {isSelected && model && (
        <mesh userData={{ exportIgnore: true }} position={[0, object.dimensions.height / 2, 0]}>
          <boxGeometry args={[object.dimensions.width, object.dimensions.height, object.dimensions.depth]} />
          <meshBasicMaterial color="#adc6ff" wireframe transparent opacity={0.55} depthTest={false} />
        </mesh>
      )}
    </group>
  );
}

function easeOutCubic(value: number): number {
  return 1 - Math.pow(1 - value, 3);
}
