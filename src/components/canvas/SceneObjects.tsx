import { useRef, useMemo, useState, useEffect } from 'react';
import * as THREE from 'three';
import { useSceneStore } from '../../store/useSceneStore';
import type { SceneObject } from '../../types/scene';
import type { ThreeEvent } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import { useUIStore } from '../../store/useUIStore';
import ModelRenderer from './ModelRenderer';

const ObjectTransformControls = ({ 
  objectRef, 
  objectId 
}: { 
  objectRef: THREE.Object3D | null; 
  objectId: string 
}) => {
  const toolMode = useSceneStore((s) => s.toolMode);
  const updateObject = useSceneStore((s) => s.updateObject);
  const setTransformDelta = useUIStore((s) => s.setTransformDelta);
  const isTransforming = useRef(false);
  const transformRef = useRef<any>(null);

  useEffect(() => {
    const controls = transformRef.current;
    if (!controls) return;

    const onDraggingChanged = (e: any) => {
      isTransforming.current = e.value;
      if (!e.value && objectRef) {
        // Finished dragging, update store
        setTransformDelta(null);
        updateObject(objectId, {
          position: objectRef.position.toArray(),
          rotation: [objectRef.rotation.x, objectRef.rotation.y, objectRef.rotation.z],
          scale: objectRef.scale.toArray(),
        });
      }
    };

    const onChange = () => {
      if (isTransforming.current && objectRef) {
        if (toolMode === 'move') {
          setTransformDelta(`Move: ΔX: ${objectRef.position.x.toFixed(2)}m, ΔY: ${objectRef.position.y.toFixed(2)}m, ΔZ: ${objectRef.position.z.toFixed(2)}m`);
        } else if (toolMode === 'scale') {
          setTransformDelta(`Scale: ${objectRef.scale.x.toFixed(2)}x, ${objectRef.scale.y.toFixed(2)}y, ${objectRef.scale.z.toFixed(2)}z`);
        } else if (toolMode === 'rotate') {
          setTransformDelta(`Rotate: ${(objectRef.rotation.x * 180 / Math.PI).toFixed(0)}°, ${(objectRef.rotation.y * 180 / Math.PI).toFixed(0)}°, ${(objectRef.rotation.z * 180 / Math.PI).toFixed(0)}°`);
        }
      }
    };

    controls.addEventListener('dragging-changed', onDraggingChanged);
    controls.addEventListener('change', onChange);
    return () => {
      controls.removeEventListener('dragging-changed', onDraggingChanged);
      controls.removeEventListener('change', onChange);
    };
  }, [objectId, objectRef, toolMode, updateObject, setTransformDelta]);

  if (!objectRef || !['move', 'rotate', 'scale'].includes(toolMode)) return null;

  return (
    <TransformControls
      ref={transformRef}
      object={objectRef}
      mode={toolMode === 'move' ? 'translate' : toolMode as any}
    />
  );
};

function TerrainBorder({ width, depth, footprint, isSelected }: { width: number; depth: number; footprint?: [number, number][]; isSelected: boolean }) {
  const lineObj = useMemo(() => {
    const g = new THREE.BufferGeometry();
    
    if (footprint && footprint.length >= 3) {
      const positions = [];
      for (const [x, z] of footprint) {
        positions.push(x, 0.03, z);
      }
      // Close the loop
      positions.push(footprint[0][0], 0.03, footprint[0][1]);
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    } else {
      const hw = width / 2, hd = depth / 2;
      g.setAttribute('position', new THREE.Float32BufferAttribute([
        -hw, 0.03, -hd,
        hw, 0.03, -hd,
        hw, 0.03, hd,
        -hw, 0.03, hd,
        -hw, 0.03, -hd,
      ], 3));
    }

    const mat = new THREE.LineBasicMaterial({
      color: isSelected ? '#6aaa6a' : '#3a6a3a',
      transparent: true,
      opacity: 0.6,
    });
    return new THREE.Line(g, mat);
  }, [width, depth, footprint, isSelected]);

  return <primitive object={lineObj} />;
}

interface OSMBuildingMeshProps {
  object: SceneObject;
  isSelected: boolean;
}

function OSMBuildingMesh({ object, isSelected, objRef }: OSMBuildingMeshProps & { objRef?: (node: THREE.Object3D | null) => void }) {
  const selectObject = useSceneStore((s) => s.selectObject);
  const openContextMenu = useSceneStore((s) => s.openContextMenu);

  const geometry = useMemo(() => {
    if (!object.footprint || object.footprint.length < 3) return null;

    const shape = new THREE.Shape();
    const fp = object.footprint;

    shape.moveTo(fp[0][0], fp[0][1]);
    for (let i = 1; i < fp.length; i++) {
      shape.lineTo(fp[i][0], fp[i][1]);
    }
    shape.closePath();

    const extrudeSettings: THREE.ExtrudeGeometryOptions = {
      steps: 1,
      depth: object.dimensions.height,
      bevelEnabled: false,
    };

    const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }, [object.footprint, object.dimensions.height]);

  if (!geometry) return null;

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    selectObject(object.id);
  };

  const handleContextMenu = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const nativeEvent = e.nativeEvent || (e as unknown as { originalEvent: MouseEvent }).originalEvent;
    if (nativeEvent) {
      openContextMenu(nativeEvent.clientX, nativeEvent.clientY, object.id);
    }
  };

  return (
    <mesh
      ref={objRef}
      geometry={geometry}
      position={object.position}
      rotation={object.rotation}
      scale={object.scale}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial
        color={isSelected ? '#6a8abf' : object.material.color}
        roughness={0.85}
        metalness={0.1}
        emissive={isSelected ? '#1a3a6a' : '#000000'}
        emissiveIntensity={isSelected ? 0.3 : 0}
        transparent={object.material.opacity !== undefined && object.material.opacity < 1}
        opacity={object.material.opacity ?? 1}
      />
      {isSelected && (
        <lineSegments>
          <edgesGeometry args={[geometry]} />
          <lineBasicMaterial color="#adc6ff" linewidth={1} />
        </lineSegments>
      )}
    </mesh>
  );
}

interface PlaceholderMeshProps {
  object: SceneObject;
  isSelected: boolean;
}

function PlaceholderMesh({ object, isSelected, objRef }: PlaceholderMeshProps & { objRef?: (node: THREE.Object3D | null) => void }) {
  const selectObject = useSceneStore((s) => s.selectObject);
  const openContextMenu = useSceneStore((s) => s.openContextMenu);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    selectObject(object.id);
  };

  const handleContextMenu = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const nativeEvent = e.nativeEvent || (e as unknown as { originalEvent: MouseEvent }).originalEvent;
    if (nativeEvent) {
      openContextMenu(nativeEvent.clientX, nativeEvent.clientY, object.id);
    }
  };

  return (
    <mesh
      ref={objRef}
      position={object.position}
      scale={[
        object.dimensions.width,
        object.dimensions.height,
        object.dimensions.depth,
      ]}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        color={isSelected ? '#7a9bdf' : object.material.color}
        roughness={0.6}
        metalness={0.3}
        emissive={isSelected ? '#2a4a8a' : '#1a2a5a'}
        emissiveIntensity={isSelected ? 0.5 : 0.15}
        transparent
        opacity={object.material.opacity ?? 0.85}
      />
      {isSelected && (
        <lineSegments>
          <edgesGeometry args={[new THREE.BoxGeometry(1, 1, 1)]} />
          <lineBasicMaterial color="#adc6ff" linewidth={1} />
        </lineSegments>
      )}
    </mesh>
  );
}

interface TerrainMeshProps {
  object: SceneObject;
  isSelected: boolean;
}

function TerrainMesh({ object, isSelected, objRef }: TerrainMeshProps & { objRef?: (node: THREE.Object3D | null) => void }) {
  const selectObject = useSceneStore((s) => s.selectObject);
  const openContextMenu = useSceneStore((s) => s.openContextMenu);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    selectObject(object.id);
  };

  const handleContextMenu = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const nativeEvent = e.nativeEvent || (e as unknown as { originalEvent: MouseEvent }).originalEvent;
    if (nativeEvent) {
      openContextMenu(nativeEvent.clientX, nativeEvent.clientY, object.id);
    }
  };

  const geometry = useMemo(() => {
    if (object.footprint && object.footprint.length >= 3) {
      const shape = new THREE.Shape();
      shape.moveTo(object.footprint[0][0], -object.footprint[0][1]); // z is negative y in 2d shape
      for (let i = 1; i < object.footprint.length; i++) {
        shape.lineTo(object.footprint[i][0], -object.footprint[i][1]);
      }
      return new THREE.ShapeGeometry(shape);
    }
    return new THREE.PlaneGeometry(object.dimensions.width, object.dimensions.depth);
  }, [object.footprint, object.dimensions.width, object.dimensions.depth]);

  return (
    <group ref={objRef} position={object.position}>
      {/* Main terrain surface */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.02, 0]}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        receiveShadow
        geometry={geometry}
      >
        <meshStandardMaterial
          color={isSelected ? '#3a5a3a' : object.material.color}
          roughness={0.95}
          metalness={0}
          emissive={isSelected ? '#1a3a1a' : '#0a1a0a'}
          emissiveIntensity={0.15}
          transparent={object.material.opacity !== undefined && object.material.opacity < 1}
          opacity={object.material.opacity ?? 1}
        />
      </mesh>

      {/* Terrain border outline */}
      <TerrainBorder
        width={object.dimensions.width}
        depth={object.dimensions.depth}
        footprint={object.footprint}
        isSelected={isSelected}
      />

      {/* Corner markers */}
      {!object.footprint && [
        [-object.dimensions.width / 2, object.dimensions.depth / 2],
        [object.dimensions.width / 2, object.dimensions.depth / 2],
        [object.dimensions.width / 2, -object.dimensions.depth / 2],
        [-object.dimensions.width / 2, -object.dimensions.depth / 2],
      ].map(([cx, cz], i) => (
        <mesh key={i} position={[cx, 0.1, -cz]} castShadow>
          <cylinderGeometry args={[0.3, 0.3, 0.2, 8]} />
          <meshStandardMaterial
            color={isSelected ? '#8aca8a' : '#5a8a5a'}
            emissive="#2a4a2a"
            emissiveIntensity={0.3}
          />
        </mesh>
      ))}
    </group>
  );
}

export default function SceneObjects() {
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const selectObject = useSceneStore((s) => s.selectObject);
  const closeContextMenu = useSceneStore((s) => s.closeContextMenu);
  const [selectedMesh, setSelectedMesh] = useState<THREE.Object3D | null>(null);

  // Clear selected mesh if selection is cleared
  useEffect(() => {
    if (!selectedObjectId) {
      setSelectedMesh(null);
    }
  }, [selectedObjectId]);

  return (
    <group
      onPointerMissed={() => {
        selectObject(null);
        closeContextMenu();
      }}
    >
      {objects.map((obj) => {
        if (!obj.visible) return null;
        const isSelected = obj.id === selectedObjectId;
        const objRef = isSelected ? setSelectedMesh : undefined;

        switch (obj.type) {
          case 'terrain':
            return (
              <TerrainMesh
                key={obj.id}
                object={obj}
                isSelected={isSelected}
                objRef={objRef}
              />
            );
          case 'osm-building':
            return (
              <OSMBuildingMesh
                key={obj.id}
                object={obj}
                isSelected={isSelected}
                objRef={objRef}
              />
            );
          case 'ai-mesh':
            if (obj.modelUrl) {
              return (
                <ModelRenderer
                  key={obj.id}
                  object={obj}
                  isSelected={isSelected}
                />
              );
            }
            return (
              <PlaceholderMesh
                key={obj.id}
                object={obj}
                isSelected={isSelected}
                objRef={objRef}
              />
            );
          case 'building':
          default:
            return (
              <PlaceholderMesh
                key={obj.id}
                object={obj}
                isSelected={isSelected}
                objRef={objRef}
              />
            );
        }
      })}

      {selectedObjectId && selectedMesh && (
        <ObjectTransformControls 
          objectId={selectedObjectId} 
          objectRef={selectedMesh} 
        />
      )}
    </group>
  );
}
