import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';

function downloadGlb(buffer: ArrayBuffer, filename: string): void {
  const url = URL.createObjectURL(new Blob([buffer], { type: 'model/gltf-binary' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stripEditorHelpers(root: THREE.Object3D): void {
  const helpers: THREE.Object3D[] = [];
  root.traverse((node) => {
    if (node.userData.exportIgnore) helpers.push(node);
  });
  for (const helper of helpers) helper.parent?.remove(helper);
}

export default function SceneExportController() {
  const request = useUIStore((state) => state.sceneExportRequest);
  const clearRequest = useUIStore((state) => state.clearSceneExportRequest);
  const setFileOperation = useUIStore((state) => state.setFileOperation);
  const { scene } = useThree();

  useEffect(() => {
    if (!request) return;
    let cancelled = false;

    const exportScene = async () => {
      const workspace = scene.getObjectByName('JazaWorkspace');
      if (!workspace) throw new Error('The scene workspace is not ready to export.');

      const selectedIds = new Set(useSceneStore.getState().selectedObjectIds);
      const candidates = workspace.children.filter((child) => {
        const id = child.userData.sceneObjectId;
        if (typeof id !== 'string') return false;
        return request.scope === 'scene' || selectedIds.has(id);
      });

      if (candidates.length === 0) {
        throw new Error(request.scope === 'selection' ? 'Select at least one visible object to export.' : 'There are no visible scene objects to export.');
      }

      setFileOperation({ status: 'working', message: `Preparing ${candidates.length} object${candidates.length === 1 ? '' : 's'} for GLB export…` });
      const exportRoot = new THREE.Group();
      exportRoot.name = 'Jaza_Export';
      for (const candidate of candidates) exportRoot.add(candidate.clone(true));
      stripEditorHelpers(exportRoot);
      exportRoot.updateMatrixWorld(true);

      const result = await new GLTFExporter().parseAsync(exportRoot, {
        binary: true,
        onlyVisible: true,
        trs: false,
      });
      if (!(result instanceof ArrayBuffer)) throw new Error('GLB exporter returned an unexpected result.');
      if (cancelled) return;

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      downloadGlb(result, `jaza-${request.scope}-${timestamp}.glb`);
      setFileOperation({ status: 'success', message: `${candidates.length} object${candidates.length === 1 ? '' : 's'} exported as GLB` });
    };

    exportScene()
      .catch((error: unknown) => {
        if (!cancelled) {
          setFileOperation({ status: 'error', message: error instanceof Error ? error.message : 'Scene export failed' });
        }
      })
      .finally(() => {
        if (!cancelled) clearRequest();
      });

    return () => {
      cancelled = true;
    };
  }, [clearRequest, request, scene, setFileOperation]);

  return null;
}
