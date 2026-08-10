import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type { SceneObject } from '../types/scene';
import { createManagedAssetUrl, releaseManagedAssetUrl } from '../utils/localAssetRegistry';

export type SupportedModelFormat = 'glb' | 'gltf' | 'obj' | 'fbx';

const MAX_MODEL_BYTES = 150 * 1024 * 1024;

function modelFormat(file: File): SupportedModelFormat {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'glb' || extension === 'gltf' || extension === 'obj' || extension === 'fbx') {
    return extension;
  }
  throw new Error('Unsupported model. Choose a GLB, glTF, OBJ, or FBX file.');
}

async function loadObject(url: string, format: SupportedModelFormat): Promise<THREE.Object3D> {
  if (format === 'glb' || format === 'gltf') {
    const result = await new GLTFLoader().loadAsync(url);
    return result.scene;
  }
  if (format === 'obj') {
    return new OBJLoader().loadAsync(url);
  }
  return new FBXLoader().loadAsync(url);
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry?.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      material.dispose();
    }
  });
}

function safeDimension(value: number): number {
  return Number.isFinite(value) && value > 0.001 ? value : 1;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `import-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function createSceneObjectFromModelFile(file: File): Promise<SceneObject> {
  if (file.size > MAX_MODEL_BYTES) {
    throw new Error('Model is larger than 150 MB. Optimize it before importing.');
  }

  const format = modelFormat(file);
  const modelUrl = createManagedAssetUrl(file);

  try {
    const model = await loadObject(modelUrl, format);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    if (bounds.isEmpty()) {
      disposeObject(model);
      throw new Error('The model contains no renderable geometry.');
    }

    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const dimensions = {
      width: safeDimension(size.x),
      height: safeDimension(size.y),
      depth: safeDimension(size.z),
    };
    const importOffset: [number, number, number] = [-center.x, -bounds.min.y, -center.z];
    disposeObject(model);

    const cleanName = file.name.replace(/\.[^.]+$/, '').trim() || 'Imported Model';
    return {
      id: createId(),
      name: cleanName,
      type: 'imported-model',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      dimensions,
      modelUrl,
      material: {
        name: 'Source Materials',
        color: '#ffffff',
        opacity: 1,
      },
      visible: true,
      metadata: {
        sourceFileName: file.name,
        sourceFormat: format,
        importOffset,
      },
    };
  } catch (error) {
    releaseManagedAssetUrl(modelUrl);
    throw error;
  }
}
