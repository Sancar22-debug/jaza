import { useRef, useMemo, useState, useEffect } from 'react';
import * as THREE from 'three';
import { useSceneStore } from '../../store/useSceneStore';
import type { SceneObject } from '../../types/scene';
import type { ThreeEvent } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import { useUIStore } from '../../store/useUIStore';
import ModelRenderer from './ModelRenderer';
import HumanScaleFigure from './HumanScaleFigure';

const ObjectTransformControls = ({ 
  objectRef, 
  objectId,
  meshMapRef,
  allSelectedIds,
}: { 
  objectRef: THREE.Object3D | null; 
  objectId: string;
  meshMapRef: React.MutableRefObject<Record<string, THREE.Object3D>>;
  allSelectedIds: string[];
}) => {
  const toolMode = useSceneStore((s) => s.toolMode);
  const updateObject = useSceneStore((s) => s.updateObject);
  const setTransformDelta = useUIStore((s) => s.setTransformDelta);
  const isTransforming = useRef(false);
  const transformRef = useRef<any>(null);

  const snapSettings = useUIStore((s) => s.snapSettings);

  // Store initial transforms when dragging starts
  const initialPrimary = useRef<{ pos: THREE.Vector3; rot: THREE.Euler; scl: THREE.Vector3 } | null>(null);
  const initialOthers = useRef<Record<string, { pos: THREE.Vector3; rot: THREE.Euler; scl: THREE.Vector3 }>>({});

  useEffect(() => {
    const controls = transformRef.current;
    if (!controls) return;

    const onDraggingChanged = (e: any) => {
      if (e.value) {
        // Drag started — snapshot initial transforms
        isTransforming.current = true;
        if (objectRef) {
          initialPrimary.current = {
            pos: objectRef.position.clone(),
            rot: objectRef.rotation.clone(),
            scl: objectRef.scale.clone(),
          };
        }
        // Snapshot sibling objects
        const others: Record<string, { pos: THREE.Vector3; rot: THREE.Euler; scl: THREE.Vector3 }> = {};
        for (const id of allSelectedIds) {
          if (id === objectId) continue;
          const mesh = meshMapRef.current[id];
          if (mesh) {
            others[id] = {
              pos: mesh.position.clone(),
              rot: mesh.rotation.clone(),
              scl: mesh.scale.clone(),
            };
          }
        }
        initialOthers.current = others;
      } else {
        // Drag ended — commit all transforms to the store
        isTransforming.current = false;
        setTransformDelta(null);
        if (!objectRef) return;

        const newScale = objectRef.scale.toArray() as [number, number, number];
        const updates: Partial<SceneObject> = {
          position: objectRef.position.toArray() as [number, number, number],
          rotation: [objectRef.rotation.x, objectRef.rotation.y, objectRef.rotation.z],
          scale: newScale,
        };

        // Bake scale into dimensions for specific types
        const obj = useSceneStore.getState().objects.find(o => o.id === objectId);
        if (obj && obj.type === 'building') {
          updates.dimensions = {
            width: newScale[0],
            height: newScale[1],
            depth: newScale[2],
          };
        } else if (obj && (obj.type === 'terrain' || obj.type === 'osm-building')) {
          updates.dimensions = {
            width: obj.dimensions.width * newScale[0],
            height: obj.dimensions.height * newScale[1],
            depth: obj.dimensions.depth * newScale[2],
          };
          if (obj.footprint) {
            updates.footprint = obj.footprint.map(([x, z]) => [x * newScale[0], z * newScale[2]]);
          }
          updates.scale = [1, 1, 1];
          objectRef.scale.set(1, 1, 1);
        }
        updateObject(objectId, updates);

        // Commit sibling transforms to the store
        for (const id of allSelectedIds) {
          if (id === objectId) continue;
          const mesh = meshMapRef.current[id];
          if (mesh) {
            const sibScale = mesh.scale.toArray() as [number, number, number];
            const sibUpdates: Partial<SceneObject> = {
              position: mesh.position.toArray() as [number, number, number],
              rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
              scale: sibScale,
            };
            const sibObj = useSceneStore.getState().objects.find(o => o.id === id);
            if (sibObj && sibObj.type === 'building') {
              sibUpdates.dimensions = { width: sibScale[0], height: sibScale[1], depth: sibScale[2] };
            } else if (sibObj && (sibObj.type === 'terrain' || sibObj.type === 'osm-building')) {
              sibUpdates.dimensions = {
                width: sibObj.dimensions.width * sibScale[0],
                height: sibObj.dimensions.height * sibScale[1],
                depth: sibObj.dimensions.depth * sibScale[2],
              };
              if (sibObj.footprint) {
                sibUpdates.footprint = sibObj.footprint.map(([x, z]) => [x * sibScale[0], z * sibScale[2]]);
              }
              sibUpdates.scale = [1, 1, 1];
              mesh.scale.set(1, 1, 1);
            }
            updateObject(id, sibUpdates);
          }
        }

        initialPrimary.current = null;
        initialOthers.current = {};
      }
    };

    const onChange = () => {
      if (!isTransforming.current || !objectRef || !initialPrimary.current) return;
      
      const mode = useSceneStore.getState().toolMode;

      // Compute delta from initial primary and apply to siblings
      if (mode === 'move') {
        const deltaPos = objectRef.position.clone().sub(initialPrimary.current.pos);
        for (const [id, init] of Object.entries(initialOthers.current)) {
          const mesh = meshMapRef.current[id];
          if (mesh) {
            mesh.position.copy(init.pos.clone().add(deltaPos));
          }
        }
        setTransformDelta(`Move: X: ${objectRef.position.x.toFixed(2)}m, Y: ${objectRef.position.y.toFixed(2)}m, Z: ${objectRef.position.z.toFixed(2)}m`);
      } else if (mode === 'rotate') {
        const deltaY = objectRef.rotation.y - initialPrimary.current.rot.y;
        // Rotate siblings around the primary's position
        for (const [id, init] of Object.entries(initialOthers.current)) {
          const mesh = meshMapRef.current[id];
          if (mesh) {
            // Rotate the position vector around the primary object's position
            const offset = init.pos.clone().sub(initialPrimary.current!.pos);
            const rotated = offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaY);
            mesh.position.copy(initialPrimary.current!.pos.clone().add(objectRef.position.clone().sub(initialPrimary.current!.pos)).add(rotated));
            mesh.rotation.set(init.rot.x, init.rot.y + deltaY, init.rot.z);
          }
        }
        setTransformDelta(`Rotate: ${(objectRef.rotation.x * 180 / Math.PI).toFixed(0)}°, ${(objectRef.rotation.y * 180 / Math.PI).toFixed(0)}°, ${(objectRef.rotation.z * 180 / Math.PI).toFixed(0)}°`);
      } else if (mode === 'scale') {
        const deltaScl = new THREE.Vector3(
          objectRef.scale.x / initialPrimary.current.scl.x,
          objectRef.scale.y / initialPrimary.current.scl.y,
          objectRef.scale.z / initialPrimary.current.scl.z,
        );
        for (const [id, init] of Object.entries(initialOthers.current)) {
          const mesh = meshMapRef.current[id];
          if (mesh) {
            mesh.scale.set(init.scl.x * deltaScl.x, init.scl.y * deltaScl.y, init.scl.z * deltaScl.z);
          }
        }
        setTransformDelta(`Scale: ${objectRef.scale.x.toFixed(2)}x, ${objectRef.scale.y.toFixed(2)}y, ${objectRef.scale.z.toFixed(2)}z`);
      }
    };

    controls.addEventListener('dragging-changed', onDraggingChanged);
    controls.addEventListener('change', onChange);
    return () => {
      controls.removeEventListener('dragging-changed', onDraggingChanged);
      controls.removeEventListener('change', onChange);
    };
  }, [objectId, objectRef, toolMode, updateObject, setTransformDelta, allSelectedIds, meshMapRef]);

  if (!objectRef || !['move', 'rotate', 'scale'].includes(toolMode)) return null;

  return (
    <TransformControls
      ref={transformRef}
      object={objectRef}
      mode={toolMode === 'move' ? 'translate' : toolMode as any}
      translationSnap={snapSettings.enabled ? snapSettings.translate : null}
      rotationSnap={snapSettings.enabled ? snapSettings.rotate * Math.PI / 180 : null}
      scaleSnap={snapSettings.enabled ? snapSettings.scale : null}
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
  const toggleSelection = useSceneStore((s) => s.toggleSelection);
  const openContextMenu = useSceneStore((s) => s.openContextMenu);

  const geometry = useMemo(() => {
    if (!object.footprint || object.footprint.length < 3) return null;

    const shape = new THREE.Shape();
    const fp = object.footprint;

    // Negate Z (which is the 2nd index in localCoords) to map correctly to ThreeJS Y when rotating
    shape.moveTo(fp[0][0], -fp[0][1]);
    for (let i = 1; i < fp.length; i++) {
      shape.lineTo(fp[i][0], -fp[i][1]);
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
        color={object.material.color}
        roughness={0.85}
        metalness={0.1}
        emissive={isSelected ? '#1a3a6a' : '#000000'}
        emissiveIntensity={isSelected ? 0.3 : 0}
        transparent={object.material.opacity !== undefined && object.material.opacity < 1}
        opacity={object.material.opacity ?? 1}
        side={THREE.DoubleSide}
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
  const toggleSelection = useSceneStore((s) => s.toggleSelection);
  const openContextMenu = useSceneStore((s) => s.openContextMenu);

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

  return (
    <mesh
      ref={objRef}
      position={object.position}
      rotation={object.rotation}
      scale={object.scale}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        color={object.material.color}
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
  const toggleSelection = useSceneStore((s) => s.toggleSelection);
  const openContextMenu = useSceneStore((s) => s.openContextMenu);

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
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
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
          color={object.material.color}
          roughness={0.95}
          metalness={0}
          emissive={isSelected ? '#2a4a2a' : '#0a1a0a'}
          emissiveIntensity={isSelected ? 0.3 : 0.15}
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
  const selectedObjectIds = useSceneStore((s) => s.selectedObjectIds);
  const selectObject = useSceneStore((s) => s.selectObject);
  const closeContextMenu = useSceneStore((s) => s.closeContextMenu);
  const meshMapRef = useRef<Record<string, THREE.Object3D>>({});
  const [primaryMesh, setPrimaryMesh] = useState<THREE.Object3D | null>(null);

  // When selection changes, update the primary mesh for TransformControls
  useEffect(() => {
    if (selectedObjectIds.length > 0) {
      const mesh = meshMapRef.current[selectedObjectIds[0]];
      setPrimaryMesh(mesh || null);
    } else {
      setPrimaryMesh(null);
      // Clean up stale refs
      meshMapRef.current = {};
    }
  }, [selectedObjectIds]);

  // Stable ref callback that stores meshes without triggering re-renders
  const makeObjRef = (id: string) => (node: THREE.Object3D | null) => {
    if (node) {
      meshMapRef.current[id] = node;
      // If this is the primary selection, update the state so TransformControls gets it
      if (useSceneStore.getState().selectedObjectIds[0] === id) {
        setPrimaryMesh(node);
      }
    }
  };

  return (
    <group
      onPointerMissed={() => {
        selectObject(null);
        closeContextMenu();
      }}
    >
      {objects.map((obj) => {
        if (!obj.visible) return null;
        const isSelected = selectedObjectIds.includes(obj.id);
        const objRef = makeObjRef(obj.id);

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
          case 'human-scale':
            return (
              <HumanScaleFigure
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

      {selectedObjectIds.length > 0 && primaryMesh && (
        <ObjectTransformControls 
          objectId={selectedObjectIds[0]} 
          objectRef={primaryMesh}
          meshMapRef={meshMapRef}
          allSelectedIds={selectedObjectIds}
        />
      )}
    </group>
  );
}
