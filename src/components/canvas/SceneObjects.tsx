import { useRef, useMemo, useState, useEffect } from 'react';
import * as THREE from 'three';
import { useSceneStore } from '../../store/useSceneStore';
import type { SceneObject } from '../../types/scene';
import type { ThreeEvent } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import { useUIStore } from '../../store/useUIStore';
import { ProceduralObjectRenderer } from './ProceduralObjectRenderer';
import ModelRenderer from './ModelRenderer';
import HumanScaleFigure from './HumanScaleFigure';
import PrimitivePartRenderer from './PrimitivePartRenderer';
import { computeBoundingBox, boxesOverlap2D } from '../../utils/spatialEngine';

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
  const transformSpace = useUIStore((s) => s.transformSpace);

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
        } else if (obj && obj.type === 'part') {
          updates.dimensions = {
            width: obj.dimensions.width * newScale[0],
            height: obj.dimensions.height * newScale[1],
            depth: obj.dimensions.depth * newScale[2],
          };
          updates.scale = [1, 1, 1];
          objectRef.scale.set(1, 1, 1);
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
            } else if (sibObj && sibObj.type === 'part') {
              sibUpdates.dimensions = {
                width: sibObj.dimensions.width * sibScale[0],
                height: sibObj.dimensions.height * sibScale[1],
                depth: sibObj.dimensions.depth * sibScale[2],
              };
              sibUpdates.scale = [1, 1, 1];
              mesh.scale.set(1, 1, 1);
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
  }, [objectId, objectRef, toolMode, updateObject, setTransformDelta, allSelectedIds, meshMapRef, transformSpace]);

  if (!objectRef || !['move', 'rotate', 'scale'].includes(toolMode)) return null;

  return (
    <TransformControls
      ref={transformRef}
      object={objectRef}
      mode={toolMode === 'move' ? 'translate' : toolMode as any}
      space={transformSpace}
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
      userData={{ sceneObjectId: object.id }}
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
        <lineSegments userData={{ exportIgnore: true }}>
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

function InteractiveProceduralMesh({ object, isSelected, objRef }: PlaceholderMeshProps & { objRef?: (node: THREE.Object3D | null) => void }) {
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
    <group userData={{ sceneObjectId: object.id }} onClick={handleClick} onContextMenu={handleContextMenu}>
      <ProceduralObjectRenderer object={object} isSelected={isSelected} objRef={objRef} isFallback={true} />
    </group>
  );
}

function InteractivePartMesh({ object, isSelected, objRef }: PlaceholderMeshProps & { objRef?: (node: THREE.Object3D | null) => void }) {
  const selectObject = useSceneStore((s) => s.selectObject);
  const toggleSelection = useSceneStore((s) => s.toggleSelection);
  const openContextMenu = useSceneStore((s) => s.openContextMenu);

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

  return (
    <group userData={{ sceneObjectId: object.id }} onClick={handleClick} onContextMenu={handleContextMenu}>
      <PrimitivePartRenderer object={object} isSelected={isSelected} objRef={objRef} />
    </group>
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
    <group ref={objRef} userData={{ sceneObjectId: object.id }} position={object.position} rotation={object.rotation} scale={object.scale}>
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
          color={object.material.color || '#95b78f'}
          roughness={0.9}
          metalness={0.02}
          emissive={isSelected ? '#7aa772' : '#2c4d2b'}
          emissiveIntensity={isSelected ? 0.16 : 0.04}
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
            color={isSelected ? '#93bb8e' : '#6e9771'}
            emissive="#4f7351"
            emissiveIntensity={0.12}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Draw red wireframe boxes around overlapping objects and objects outside terrain.
 */
function OverlapWarnings({ objects }: { objects: SceneObject[] }) {
  const terrain = objects.find((o) => o.type === 'terrain');

  const { overlaps, outsideTerrain } = useMemo(() => {
    const nonTerrain = objects.filter((o) => o.type !== 'terrain' && o.visible);
    const pairs: { a: SceneObject; b: SceneObject }[] = [];
    for (let i = 0; i < nonTerrain.length; i++) {
      for (let j = i + 1; j < nonTerrain.length; j++) {
        const bboxA = computeBoundingBox(nonTerrain[i]);
        const bboxB = computeBoundingBox(nonTerrain[j]);
        if (boxesOverlap2D(bboxA, bboxB, 0)) {
          pairs.push({ a: nonTerrain[i], b: nonTerrain[j] });
        }
      }
    }

    const outside: SceneObject[] = [];
    if (terrain) {
      const tBbox = terrain.footprint && terrain.footprint.length >= 3
        ? (() => {
            const [px, , pz] = terrain.position;
            let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
            for (const [fx, fz] of terrain.footprint!) {
              minX = Math.min(minX, px + fx); maxX = Math.max(maxX, px + fx);
              minZ = Math.min(minZ, pz + fz); maxZ = Math.max(maxZ, pz + fz);
            }
            return { minX, maxX, minZ, maxZ };
          })()
        : (() => {
            const tb = computeBoundingBox(terrain);
            return { minX: tb.minX, maxX: tb.maxX, minZ: tb.minZ, maxZ: tb.maxZ };
          })();

      for (const obj of nonTerrain) {
        const bbox = computeBoundingBox(obj);
        if (bbox.minX < tBbox.minX || bbox.maxX > tBbox.maxX || bbox.minZ < tBbox.minZ || bbox.maxZ > tBbox.maxZ) {
          outside.push(obj);
        }
      }
    }

    return { overlaps: pairs, outsideTerrain: outside };
  }, [objects, terrain]);

  if (overlaps.length === 0 && outsideTerrain.length === 0) return null;

  return (
    <group>
      {overlaps.map((pair, idx) => {
        const bboxA = computeBoundingBox(pair.a);
        const bboxB = computeBoundingBox(pair.b);
        return (
          <group key={`overlap-${idx}`}>
            <mesh position={[bboxA.centerX, bboxA.centerY + bboxA.height / 2, bboxA.centerZ]}>
              <boxGeometry args={[bboxA.width, bboxA.height, bboxA.depth]} />
              <meshBasicMaterial color="#ff3333" wireframe transparent opacity={0.5} />
            </mesh>
            <mesh position={[bboxB.centerX, bboxB.centerY + bboxB.height / 2, bboxB.centerZ]}>
              <boxGeometry args={[bboxB.width, bboxB.height, bboxB.depth]} />
              <meshBasicMaterial color="#ff3333" wireframe transparent opacity={0.5} />
            </mesh>
          </group>
        );
      })}
      {outsideTerrain.map((obj) => {
        const bbox = computeBoundingBox(obj);
        return (
          <mesh key={`outside-${obj.id}`} position={[bbox.centerX, bbox.centerY + bbox.height / 2, bbox.centerZ]}>
            <boxGeometry args={[bbox.width, bbox.height, bbox.depth]} />
            <meshBasicMaterial color="#ff8800" wireframe transparent opacity={0.5} />
          </mesh>
        );
      })}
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
      name="JazaWorkspace"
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
          case 'part':
            return (
              <InteractivePartMesh
                key={obj.id}
                object={obj}
                isSelected={isSelected}
                objRef={objRef}
              />
            );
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
          case 'imported-model':
            if (obj.modelUrl) {
              return (
                <ModelRenderer
                  key={obj.id}
                  object={obj}
                  isSelected={isSelected}
                  objRef={objRef}
                />
              );
            }
            return (
              <InteractiveProceduralMesh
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
              <InteractiveProceduralMesh
                key={obj.id}
                object={obj}
                isSelected={isSelected}
                objRef={objRef}
              />
            );
        }
      })}

      <OverlapWarnings objects={objects} />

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
