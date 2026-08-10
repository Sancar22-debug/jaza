import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { SceneObject, PrimitiveShape } from '../../types/scene';

interface PrimitivePartRendererProps {
  object: SceneObject;
  isSelected: boolean;
  objRef?: (node: THREE.Object3D | null) => void;
}

interface LoadedTexture {
  url: string;
  texture: THREE.Texture;
}

function createWedgeGeometry(): THREE.BufferGeometry {
  // A unit triangular prism. Object dimensions are applied as mesh scale so
  // the persisted width/height/depth remain the mathematical source of truth.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.5, -0.5, -0.5,
     0.5, -0.5, -0.5,
    -0.5,  0.5, -0.5,
    -0.5, -0.5,  0.5,
     0.5, -0.5,  0.5,
    -0.5,  0.5,  0.5,
  ], 3));
  geometry.setIndex([
    0, 2, 1,
    3, 4, 5,
    0, 1, 4, 0, 4, 3,
    0, 3, 5, 0, 5, 2,
    2, 5, 4, 2, 4, 1,
  ]);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

function createPartGeometry(shape: PrimitiveShape): THREE.BufferGeometry {
  switch (shape) {
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 32, 20);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 32, 1, false);
    case 'wedge':
      return createWedgeGeometry();
    case 'block':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

export default function PrimitivePartRenderer({ object, isSelected, objRef }: PrimitivePartRendererProps) {
  const shape = (object.metadata?.primitiveShape ?? 'block') as PrimitiveShape;
  const [loadedTexture, setLoadedTexture] = useState<LoadedTexture | null>(null);
  const repeatX = object.material.textureRepeat?.[0] ?? 1;
  const repeatY = object.material.textureRepeat?.[1] ?? 1;

  const geometry = useMemo(() => createPartGeometry(shape), [shape]);
  const selectionGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      selectionGeometry.dispose();
    };
  }, [geometry, selectionGeometry]);

  useEffect(() => {
    const textureUrl = object.material.textureUrl;
    if (!textureUrl) return;

    let cancelled = false;
    let ownedTexture: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    loader.load(
      textureUrl,
      (loaded) => {
        if (cancelled) {
          loaded.dispose();
          return;
        }
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.wrapS = THREE.RepeatWrapping;
        loaded.wrapT = THREE.RepeatWrapping;
        loaded.repeat.set(repeatX, repeatY);
        ownedTexture = loaded;
        setLoadedTexture({ url: textureUrl, texture: loaded });
      },
      undefined,
      () => {
        // The part remains usable with its base PBR color when a map fails.
      }
    );

    return () => {
      cancelled = true;
      ownedTexture?.dispose();
    };
  }, [object.material.textureUrl, repeatX, repeatY]);

  const texture = loadedTexture && loadedTexture.url === object.material.textureUrl ? loadedTexture.texture : null;

  const dimensions = object.dimensions;

  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh geometry={geometry} scale={[dimensions.width, dimensions.height, dimensions.depth]} castShadow receiveShadow>
        <meshStandardMaterial
          color={object.material.color}
          map={texture}
          roughness={object.material.roughness ?? 0.72}
          metalness={object.material.metalness ?? 0.04}
          transparent={(object.material.opacity ?? 1) < 1}
          opacity={object.material.opacity ?? 1}
          emissive={isSelected ? '#162b4d' : '#000000'}
          emissiveIntensity={isSelected ? 0.22 : 0}
        />
      </mesh>
      {isSelected && (
        <lineSegments userData={{ exportIgnore: true }} geometry={selectionGeometry} scale={[dimensions.width * 1.01, dimensions.height * 1.01, dimensions.depth * 1.01]}>
          <lineBasicMaterial color="#adc6ff" transparent opacity={0.9} depthTest={false} />
        </lineSegments>
      )}
    </group>
  );
}
