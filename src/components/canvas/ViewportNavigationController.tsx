import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { useUIStore } from '../../store/useUIStore';

type OrbitControlsInstance = ComponentRef<typeof OrbitControls>;

interface ViewportNavigationControllerProps {
  controlsRef: RefObject<OrbitControlsInstance | null>;
}

const MOVEMENT_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e']);
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const CAMERA_FORWARD = new THREE.Vector3(0, 0, -1);
const CAMERA_RIGHT = new THREE.Vector3(1, 0, 0);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
}

/**
 * Editor fly navigation keeps the OrbitControls target and camera position moving by the same
 * world-space delta. This preserves orbit distance when the user releases the keys. Forward and
 * strafe directions come from the camera quaternion; Q/E deliberately use global Y so vertical
 * movement remains predictable in Jaza's Y-up architectural coordinate system.
 */
export default function ViewportNavigationController({ controlsRef }: ViewportNavigationControllerProps) {
  const { camera, gl } = useThree();
  const setCameraMoveSpeed = useUIStore((state) => state.setCameraMoveSpeed);
  const setCameraNavigationActive = useUIStore((state) => state.setCameraNavigationActive);

  const pressedKeysRef = useRef(new Set<string>());
  const velocityRef = useRef(new THREE.Vector3());
  const isViewportFocusedRef = useRef(false);
  const isLookingRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const suppressContextMenuRef = useRef(false);
  const orbitDistanceRef = useRef(20);
  const directionRef = useRef(new THREE.Vector3());
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());
  const movementRef = useRef(new THREE.Vector3());
  const lookTargetRef = useRef(new THREE.Vector3());
  const sphericalRef = useRef(new THREE.Spherical());

  useEffect(() => {
    const canvas = gl.domElement;

    const clearMovement = () => {
      pressedKeysRef.current.clear();
      velocityRef.current.set(0, 0, 0);
    };

    const handleFocus = () => {
      isViewportFocusedRef.current = true;
      setCameraNavigationActive(true);
    };

    const handleBlur = () => {
      isViewportFocusedRef.current = false;
      isLookingRef.current = false;
      pointerIdRef.current = null;
      clearMovement();
      if (controlsRef.current) {
        controlsRef.current.enabled = true;
        controlsRef.current.update();
      }
      setCameraNavigationActive(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isViewportFocusedRef.current || isEditableTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (!MOVEMENT_KEYS.has(key) && key !== 'shift' && key !== 'alt') return;
      event.preventDefault();
      pressedKeysRef.current.add(key);
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      pressedKeysRef.current.delete(event.key.toLowerCase());
    };

    const handlePointerDown = (event: PointerEvent) => {
      canvas.focus({ preventScroll: true });
      if (event.button !== 2) return;

      isLookingRef.current = true;
      suppressContextMenuRef.current = false;
      pointerIdRef.current = event.pointerId;
      canvas.setPointerCapture(event.pointerId);

      const controls = controlsRef.current;
      if (controls) {
        orbitDistanceRef.current = Math.max(camera.position.distanceTo(controls.target), 1);
        controls.enabled = false;
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!isLookingRef.current || event.pointerId !== pointerIdRef.current) return;
      if (event.movementX === 0 && event.movementY === 0) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      suppressContextMenuRef.current = true;

      const direction = directionRef.current.copy(CAMERA_FORWARD).applyQuaternion(camera.quaternion).normalize();
      const spherical = sphericalRef.current.setFromVector3(direction);
      spherical.theta -= event.movementX * 0.0023;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi + event.movementY * 0.0023, 0.03, Math.PI - 0.03);
      direction.setFromSpherical(spherical).normalize();

      camera.lookAt(lookTargetRef.current.copy(camera.position).add(direction));
      const controls = controlsRef.current;
      if (controls) controls.target.copy(camera.position).addScaledVector(direction, orbitDistanceRef.current);
    };

    const finishLooking = (event?: PointerEvent) => {
      if (!isLookingRef.current) return;
      isLookingRef.current = false;
      if (event) {
        if (suppressContextMenuRef.current) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      }
      pointerIdRef.current = null;
      if (controlsRef.current) {
        controlsRef.current.enabled = true;
        controlsRef.current.update();
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (!suppressContextMenuRef.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressContextMenuRef.current = false;
    };

    const handleWheel = (event: WheelEvent) => {
      if (!isLookingRef.current) return;
      event.preventDefault();
      const currentSpeed = useUIStore.getState().cameraMoveSpeed;
      setCameraMoveSpeed(currentSpeed * Math.exp(-event.deltaY * 0.0015));
    };

    canvas.addEventListener('focus', handleFocus);
    canvas.addEventListener('blur', handleBlur);
    canvas.addEventListener('pointerdown', handlePointerDown, true);
    canvas.addEventListener('pointermove', handlePointerMove, true);
    canvas.addEventListener('pointerup', finishLooking, true);
    canvas.addEventListener('pointercancel', finishLooking, true);
    canvas.addEventListener('contextmenu', handleContextMenu, true);
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      canvas.removeEventListener('focus', handleFocus);
      canvas.removeEventListener('blur', handleBlur);
      canvas.removeEventListener('pointerdown', handlePointerDown, true);
      canvas.removeEventListener('pointermove', handlePointerMove, true);
      canvas.removeEventListener('pointerup', finishLooking, true);
      canvas.removeEventListener('pointercancel', finishLooking, true);
      canvas.removeEventListener('contextmenu', handleContextMenu, true);
      canvas.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      setCameraNavigationActive(false);
    };
  }, [camera, controlsRef, gl, setCameraMoveSpeed, setCameraNavigationActive]);

  useFrame((_, delta) => {
    if (!isViewportFocusedRef.current) return;

    const keys = pressedKeysRef.current;
    const direction = directionRef.current.set(0, 0, 0);
    const forward = forwardRef.current.copy(CAMERA_FORWARD).applyQuaternion(camera.quaternion).normalize();
    const right = rightRef.current.copy(CAMERA_RIGHT).applyQuaternion(camera.quaternion).normalize();

    if (keys.has('w')) direction.add(forward);
    if (keys.has('s')) direction.sub(forward);
    if (keys.has('d')) direction.add(right);
    if (keys.has('a')) direction.sub(right);
    if (keys.has('e')) direction.add(WORLD_UP);
    if (keys.has('q')) direction.sub(WORLD_UP);

    const speedFactor = keys.has('shift') ? 3 : keys.has('alt') ? 0.2 : 1;
    const desiredVelocity = direction.lengthSq() > 0
      ? direction.normalize().multiplyScalar(useUIStore.getState().cameraMoveSpeed * speedFactor)
      : direction;
    const response = 1 - Math.exp(-14 * Math.min(delta, 0.1));
    velocityRef.current.lerp(desiredVelocity, response);

    if (velocityRef.current.lengthSq() < 0.0001) {
      velocityRef.current.set(0, 0, 0);
      return;
    }

    const movement = movementRef.current.copy(velocityRef.current).multiplyScalar(Math.min(delta, 0.1));
    camera.position.add(movement);
    const controls = controlsRef.current;
    if (controls) {
      controls.target.add(movement);
      if (!isLookingRef.current) controls.update();
    }
  });

  return null;
}
