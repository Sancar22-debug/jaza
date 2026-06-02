import { useRef, useEffect, useCallback, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useSceneStore } from '../../store/useSceneStore';
import type { SceneObject } from '../../types/scene';
import { ProceduralObjectRenderer } from './ProceduralObjectRenderer';

interface ModelRendererProps {
  object: SceneObject;
  isSelected: boolean;
  objRef?: (node: THREE.Object3D | null) => void;
}

export default function ModelRenderer({ object, isSelected, objRef }: ModelRendererProps) {
  const innerRef = useRef<THREE.Group>(null);
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleSelection = useSceneStore((s) => s.toggleSelection);
  const scaleProgress = useRef(0);
  const [sceneObject, setSceneObject] = useState<THREE.Object3D | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const setRefs = useCallback(
    (node: THREE.Group | null) => {
      innerRef.current = node;
      objRef?.(node);
    },
    [objRef]
  );

  useEffect(() => {
    if (!object.modelUrl) {
      setSceneObject(null);
      setLoadError('Missing model URL');
      return;
    }

    let disposed = false;
    const loader = new GLTFLoader();
    setSceneObject(null);
    setLoadError(null);

    loader.load(
      object.modelUrl,
      (gltf) => {
        if (disposed) return;
        const cloned = gltf.scene.clone(true);
        cloned.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        setSceneObject(cloned);
      },
      undefined,
      (error) => {
        if (disposed) return;
        const message = error instanceof Error ? error.message : 'Unknown GLB load failure';
        setLoadError(message);
        // eslint-disable-next-line no-console
        console.error(`Generated model URL failed to load: ${object.modelUrl}`, error);
      }
    );

    return () => {
      disposed = true;
    };
  }, [object.modelUrl]);

  useEffect(() => {
    scaleProgress.current = 0;
  }, [object.modelUrl, sceneObject, loadError]);

  useFrame((_, delta) => {
    if (!innerRef.current) return;
    if (scaleProgress.current < 1) {
      scaleProgress.current = Math.min(1, scaleProgress.current + delta * 2);
      const t = easeOutCubic(scaleProgress.current);
      innerRef.current.scale.set(
        Math.max(object.scale[0] * t, 0.001),
        Math.max(object.scale[1] * t, 0.001),
        Math.max(object.scale[2] * t, 0.001)
      );
    } else {
      innerRef.current.scale.set(object.scale[0], object.scale[1], object.scale[2]);
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.shiftKey) {
      toggleSelection(object.id);
    } else {
      selectObject(object.id);
    }
  };

  const clonedScene = sceneObject?.clone(true) ?? null;
  if (clonedScene && isSelected) {
    clonedScene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const baseMaterial = Array.isArray(child.material) ? child.material[0] : child.material;
        const highlighted = (baseMaterial as THREE.MeshStandardMaterial).clone();
        highlighted.emissive = new THREE.Color('#2a4a8a');
        highlighted.emissiveIntensity = 0.35;
        child.material = highlighted;
      }
    });
  }

  return (
    <group
      ref={setRefs}
      position={object.position}
      rotation={object.rotation}
      scale={[0.001, 0.001, 0.001]}
      onClick={handleClick}
    >
      {clonedScene ? (
        <primitive object={clonedScene} />
      ) : (
        <group>
          <ProceduralObjectRenderer object={object} isSelected={isSelected} isFallback={!!loadError} />
        </group>
      )}
    </group>
  );
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
