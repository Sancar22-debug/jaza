import { useRef, useEffect } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useSceneStore } from '../../store/useSceneStore';
import type { SceneObject } from '../../types/scene';

interface ModelRendererProps {
  object: SceneObject;
  isSelected: boolean;
}

export default function ModelRenderer({ object, isSelected }: ModelRendererProps) {
  const groupRef = useRef<THREE.Group>(null);
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleSelection = useSceneStore((s) => s.toggleSelection);
  const scaleProgress = useRef(0);

  // Load the GLB/GLTF model
  const { scene } = useGLTF(object.modelUrl!);

  // Entrance animation: scale from 0 → 1
  useEffect(() => {
    scaleProgress.current = 0;
  }, [object.modelUrl]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;

    if (scaleProgress.current < 1) {
      scaleProgress.current = Math.min(1, scaleProgress.current + delta * 2);
      const t = easeOutCubic(scaleProgress.current);
      groupRef.current.scale.setScalar(t);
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

  // Clone the scene so each instance is independent
  const clonedScene = scene.clone();

  // Apply selection highlight
  if (isSelected) {
    clonedScene.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material) {
        const mat = (child.material as THREE.MeshStandardMaterial).clone();
        mat.emissive = new THREE.Color('#2a4a8a');
        mat.emissiveIntensity = 0.4;
        child.material = mat;
      }
    });
  }

  return (
    <group
      ref={groupRef}
      position={object.position}
      rotation={object.rotation}
      scale={object.scale}
      onClick={handleClick}
    >
      <primitive
        object={clonedScene}
        castShadow
        receiveShadow
      />
    </group>
  );
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
