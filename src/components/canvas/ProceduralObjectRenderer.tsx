import { useMemo } from 'react';
import * as THREE from 'three';
import type { SceneObject } from '../../types/scene';
import { Text } from '@react-three/drei';

interface ProceduralObjectRendererProps {
  object: SceneObject;
  isSelected?: boolean;
  objRef?: any;
  isFallback?: boolean;
}

function SelectionWireframe({ width, height, depth }: { width: number; height: number; depth: number }) {
  const geo = useMemo(() => new THREE.BoxGeometry(width, height, depth), [width, height, depth]);
  return (
    <lineSegments>
      <edgesGeometry args={[geo]} />
      <lineBasicMaterial color="#4a8aed" linewidth={2} />
    </lineSegments>
  );
}

function ProceduralFence({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  
  // Simple fence: post at ends, rails, pickets
  const pickets = [];
  const numPickets = Math.max(3, Math.floor(width / 0.3));
  const spacing = width / numPickets;
  
  for (let i = 0; i < numPickets; i++) {
    const x = -width / 2 + (i + 0.5) * spacing;
    pickets.push(
      <mesh key={i} position={[x, height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.1, height * 0.9, depth * 0.5]} />
        <meshStandardMaterial color={object.material.color || "#8b5a2b"} roughness={0.8} />
      </mesh>
    );
  }

  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      {pickets}
      <mesh position={[0, height * 0.75, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, 0.1, depth * 0.6]} />
        <meshStandardMaterial color={object.material.color || "#8b5a2b"} roughness={0.8} />
      </mesh>
      <mesh position={[0, height * 0.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, 0.1, depth * 0.6]} />
        <meshStandardMaterial color={object.material.color || "#8b5a2b"} roughness={0.8} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralTree({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  const radius = Math.min(width, depth) / 2;
  const trunkHeight = height * 0.4;
  const trunkRadius = radius * 0.15;
  const canopyRadius = radius;
  
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      {/* Trunk */}
      <mesh position={[0, trunkHeight / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[trunkRadius * 0.7, trunkRadius, trunkHeight, 8]} />
        <meshStandardMaterial color="#5c4033" roughness={0.9} />
      </mesh>
      
      {/* Canopy */}
      <mesh position={[0, trunkHeight + canopyRadius * 0.6, 0]} castShadow receiveShadow>
        <sphereGeometry args={[canopyRadius, 16, 16]} />
        <meshStandardMaterial color={object.material.color || "#2d5a27"} roughness={0.8} />
      </mesh>
      <mesh position={[canopyRadius * 0.4, trunkHeight + canopyRadius * 0.3, canopyRadius * 0.3]} castShadow receiveShadow>
        <sphereGeometry args={[canopyRadius * 0.7, 16, 16]} />
        <meshStandardMaterial color={object.material.color || "#35682d"} roughness={0.8} />
      </mesh>
      <mesh position={[-canopyRadius * 0.3, trunkHeight + canopyRadius * 0.4, -canopyRadius * 0.4]} castShadow receiveShadow>
        <sphereGeometry args={[canopyRadius * 0.8, 16, 16]} />
        <meshStandardMaterial color={object.material.color || "#274f22"} roughness={0.8} />
      </mesh>
      
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralBush({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <sphereGeometry args={[Math.min(width, height, depth) / 2, 16, 16]} />
        <meshStandardMaterial color={object.material.color || "#3a7a2e"} roughness={0.9} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralPool({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      {/* Outer border */}
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, 0.1, depth]} />
        <meshStandardMaterial color="#e0e0e0" roughness={0.9} />
      </mesh>
      {/* Water surface */}
      <mesh position={[0, 0.1, 0]} receiveShadow>
        <boxGeometry args={[width * 0.9, 0.02, depth * 0.9]} />
        <meshStandardMaterial color="#40b0e0" roughness={0.1} metalness={0.8} transparent opacity={0.8} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralPath({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, depth } = object.dimensions;
  const h = 0.05;
  
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, h, depth]} />
        <meshStandardMaterial color={object.material.color || "#808080"} roughness={0.9} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={h} depth={depth} />}
    </group>
  );
}

function ProceduralBench({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  const seatHeight = height * 0.5;
  const thickness = 0.08;
  const legColor = "#2a2a2a";
  const woodColor = object.material.color || "#8b5a2b";
  
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      {/* Seat */}
      <mesh position={[0, seatHeight, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, thickness, depth]} />
        <meshStandardMaterial color={woodColor} roughness={0.8} />
      </mesh>
      {/* Backrest */}
      <mesh position={[0, seatHeight + (height - seatHeight)/2, -depth/2 + thickness/2]} castShadow receiveShadow>
        <boxGeometry args={[width, height - seatHeight, thickness]} />
        <meshStandardMaterial color={woodColor} roughness={0.8} />
      </mesh>
      {/* Legs */}
      <mesh position={[-width/2 + 0.1, seatHeight/2, -depth/2 + 0.1]} castShadow receiveShadow>
        <boxGeometry args={[0.08, seatHeight, 0.08]} />
        <meshStandardMaterial color={legColor} />
      </mesh>
      <mesh position={[width/2 - 0.1, seatHeight/2, -depth/2 + 0.1]} castShadow receiveShadow>
        <boxGeometry args={[0.08, seatHeight, 0.08]} />
        <meshStandardMaterial color={legColor} />
      </mesh>
      <mesh position={[-width/2 + 0.1, seatHeight/2, depth/2 - 0.1]} castShadow receiveShadow>
        <boxGeometry args={[0.08, seatHeight, 0.08]} />
        <meshStandardMaterial color={legColor} />
      </mesh>
      <mesh position={[width/2 - 0.1, seatHeight/2, depth/2 - 0.1]} castShadow receiveShadow>
        <boxGeometry args={[0.08, seatHeight, 0.08]} />
        <meshStandardMaterial color={legColor} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralTable({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  const thickness = 0.05;
  const color = object.material.color || "#8b5a2b";
  
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[0, height - thickness/2, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, thickness, depth]} />
        <meshStandardMaterial color={color} roughness={0.8} />
      </mesh>
      {/* Legs */}
      <mesh position={[-width/2 + 0.1, height/2, -depth/2 + 0.1]} castShadow receiveShadow>
        <cylinderGeometry args={[0.05, 0.05, height, 8]} />
        <meshStandardMaterial color="#444" />
      </mesh>
      <mesh position={[width/2 - 0.1, height/2, -depth/2 + 0.1]} castShadow receiveShadow>
        <cylinderGeometry args={[0.05, 0.05, height, 8]} />
        <meshStandardMaterial color="#444" />
      </mesh>
      <mesh position={[-width/2 + 0.1, height/2, depth/2 - 0.1]} castShadow receiveShadow>
        <cylinderGeometry args={[0.05, 0.05, height, 8]} />
        <meshStandardMaterial color="#444" />
      </mesh>
      <mesh position={[width/2 - 0.1, height/2, depth/2 - 0.1]} castShadow receiveShadow>
        <cylinderGeometry args={[0.05, 0.05, height, 8]} />
        <meshStandardMaterial color="#444" />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralLamp({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { height } = object.dimensions;
  const poleColor = "#222";
  
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.05, 0.08, height, 8]} />
        <meshStandardMaterial color={poleColor} roughness={0.5} metalness={0.8} />
      </mesh>
      <mesh position={[0, height, 0]}>
        <sphereGeometry args={[0.2, 16, 16]} />
        <meshStandardMaterial color="#ffeedd" emissive="#ffddaa" emissiveIntensity={0.8} />
      </mesh>
      {isSelected && <SelectionWireframe width={0.4} height={height + 0.2} depth={0.4} />}
    </group>
  );
}

function ProceduralFountain({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  const r = Math.min(width, depth) / 2;
  const stoneColor = "#c0c0c0";
  
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      {/* Basin */}
      <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, 0.4, 32]} />
        <meshStandardMaterial color={stoneColor} roughness={0.9} />
      </mesh>
      {/* Water inside */}
      <mesh position={[0, 0.35, 0]} receiveShadow>
        <cylinderGeometry args={[r * 0.9, r * 0.9, 0.1, 32]} />
        <meshStandardMaterial color="#40b0e0" transparent opacity={0.8} />
      </mesh>
      {/* Center Pedestal */}
      <mesh position={[0, height/2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r * 0.2, r * 0.3, height, 16]} />
        <meshStandardMaterial color={stoneColor} roughness={0.9} />
      </mesh>
      {/* Top Bowl */}
      <mesh position={[0, height, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r * 0.6, r * 0.2, 0.2, 16]} />
        <meshStandardMaterial color={stoneColor} roughness={0.9} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralGazebo({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  const woodColor = object.material.color || "#8b5a2b";
  const postR = 0.1;
  const roofH = height * 0.3;
  const baseH = height - roofH;
  
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[-width/2 + postR, baseH/2, -depth/2 + postR]} castShadow receiveShadow>
        <boxGeometry args={[postR*2, baseH, postR*2]} />
        <meshStandardMaterial color={woodColor} roughness={0.9} />
      </mesh>
      <mesh position={[width/2 - postR, baseH/2, -depth/2 + postR]} castShadow receiveShadow>
        <boxGeometry args={[postR*2, baseH, postR*2]} />
        <meshStandardMaterial color={woodColor} roughness={0.9} />
      </mesh>
      <mesh position={[-width/2 + postR, baseH/2, depth/2 - postR]} castShadow receiveShadow>
        <boxGeometry args={[postR*2, baseH, postR*2]} />
        <meshStandardMaterial color={woodColor} roughness={0.9} />
      </mesh>
      <mesh position={[width/2 - postR, baseH/2, depth/2 - postR]} castShadow receiveShadow>
        <boxGeometry args={[postR*2, baseH, postR*2]} />
        <meshStandardMaterial color={woodColor} roughness={0.9} />
      </mesh>
      
      {/* Roof */}
      <mesh position={[0, baseH + roofH/2, 0]} castShadow receiveShadow>
        <coneGeometry args={[Math.max(width, depth)*0.7, roofH, 4]} />
        <meshStandardMaterial color="#444" roughness={0.9} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralRock({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <dodecahedronGeometry args={[Math.min(width, height, depth) / 2]} />
        <meshStandardMaterial color={object.material.color || "#888"} roughness={0.9} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralFlowerBed({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial color="#3c2a1a" roughness={0.9} />
      </mesh>
      {/* A few flowers */}
      <mesh position={[-width*0.2, height, -depth*0.2]}>
        <sphereGeometry args={[0.1, 8, 8]} />
        <meshStandardMaterial color="#ff4040" />
      </mesh>
      <mesh position={[width*0.2, height, depth*0.2]}>
        <sphereGeometry args={[0.1, 8, 8]} />
        <meshStandardMaterial color="#ffff40" />
      </mesh>
      <mesh position={[0, height, 0]}>
        <sphereGeometry args={[0.1, 8, 8]} />
        <meshStandardMaterial color="#4040ff" />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralPlanter({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  const r = Math.min(width, depth) / 2;
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[0, height * 0.3, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r*0.7, height*0.6, 16]} />
        <meshStandardMaterial color="#c06040" roughness={0.9} />
      </mesh>
      <mesh position={[0, height * 0.8, 0]} castShadow receiveShadow>
        <sphereGeometry args={[r*0.9, 16, 16]} />
        <meshStandardMaterial color="#3a7a2e" roughness={0.9} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralStatue({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  const baseH = height * 0.3;
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[0, baseH/2, 0]} castShadow receiveShadow>
        <boxGeometry args={[width*0.8, baseH, depth*0.8]} />
        <meshStandardMaterial color="#ccc" roughness={0.9} />
      </mesh>
      <mesh position={[0, baseH + (height-baseH)/2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[width*0.3, width*0.4, height-baseH, 16]} />
        <meshStandardMaterial color="#e0e0e0" roughness={0.5} metalness={0.2} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function ProceduralUmbrella({ object, isSelected, objRef }: ProceduralObjectRendererProps) {
  const { width, height, depth } = object.dimensions;
  const poleColor = "#222";
  const canopyColor = object.material.color || "#e0e0e0";
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.03, 0.03, height, 8]} />
        <meshStandardMaterial color={poleColor} roughness={0.5} metalness={0.8} />
      </mesh>
      <mesh position={[0, height - 0.2, 0]} castShadow receiveShadow>
        <coneGeometry args={[Math.max(width, depth)/2, 0.4, 16]} />
        <meshStandardMaterial color={canopyColor} roughness={0.9} />
      </mesh>
      {isSelected && <SelectionWireframe width={width} height={height} depth={depth} />}
    </group>
  );
}

function TypedPlaceholder({ object, isSelected, objRef, isFallback }: ProceduralObjectRendererProps) {
  return (
    <group ref={objRef} position={object.position} rotation={object.rotation} scale={object.scale}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[object.dimensions.width, object.dimensions.height, object.dimensions.depth]} />
        <meshStandardMaterial 
          color={isFallback ? '#a35050' : (object.material.color || '#888')} 
          roughness={0.6} 
          metalness={0.3}
          emissive={isSelected ? '#2a4a8a' : (isFallback ? '#4a1515' : '#1a2a5a')} 
          emissiveIntensity={isSelected ? 0.5 : 0.15}
          transparent 
          opacity={object.material.opacity ?? 0.85} 
        />
      </mesh>
      {isSelected && (
        <lineSegments>
          <edgesGeometry args={[new THREE.BoxGeometry(object.dimensions.width, object.dimensions.height, object.dimensions.depth)]} />
          <lineBasicMaterial color="#4a8aed" linewidth={2} />
        </lineSegments>
      )}
      <Text
        position={[0, object.dimensions.height / 2 + 0.5, 0]}
        fontSize={0.4}
        color={isFallback ? "#ff6b6b" : "white"}
        anchorX="center"
        anchorY="middle"
        outlineWidth={0.05}
        outlineColor="black"
      >
        {isFallback ? "⏳ Loading Model..." : object.name}
      </Text>
    </group>
  );
}

function FallbackBadge({ height }: { height: number }) {
  return (
    <group position={[0, height + 0.8, 0]}>
      <mesh>
        <planeGeometry args={[1.8, 0.4]} />
        <meshBasicMaterial color="#a35050" transparent opacity={0.8} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <Text
        position={[0, 0, 0.01]}
        fontSize={0.2}
        color="white"
        anchorX="center"
        anchorY="middle"
        outlineWidth={0.02}
        outlineColor="black"
      >
        Fallback Asset
      </Text>
    </group>
  );
}

export function ProceduralObjectRenderer({ object, isSelected, objRef, isFallback }: ProceduralObjectRendererProps) {
  const metadata = object.metadata as Record<string, string> | undefined;
  const type = (object.name.toLowerCase() + ' ' + object.type.toLowerCase() + (metadata?.route ? ' ' + metadata.route : ''));
  
  let RendererComponent;
  
  if (type.includes('fence') || type.includes('railing') || type.includes('wall')) {
    RendererComponent = <ProceduralFence object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('tree') || type.includes('palm') || type.includes('oak') || type.includes('pine')) {
    RendererComponent = <ProceduralTree object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('bush') || type.includes('shrub') || type.includes('hedge')) {
    RendererComponent = <ProceduralBush object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('pool') || type.includes('swimming')) {
    RendererComponent = <ProceduralPool object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('path') || type.includes('walkway') || type.includes('deck') || type.includes('patio')) {
    RendererComponent = <ProceduralPath object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('bench') || type.includes('seat') || type.includes('chair')) {
    RendererComponent = <ProceduralBench object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('table')) {
    RendererComponent = <ProceduralTable object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('lamp') || type.includes('lantern') || type.includes('light')) {
    RendererComponent = <ProceduralLamp object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('fountain') || type.includes('water feature')) {
    RendererComponent = <ProceduralFountain object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('gazebo') || type.includes('pergola')) {
    RendererComponent = <ProceduralGazebo object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('rock') || type.includes('boulder') || type.includes('stone')) {
    RendererComponent = <ProceduralRock object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('flower') || type.includes('garden')) {
    RendererComponent = <ProceduralFlowerBed object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('planter') || type.includes('pot')) {
    RendererComponent = <ProceduralPlanter object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('statue') || type.includes('sculpture')) {
    RendererComponent = <ProceduralStatue object={object} isSelected={isSelected} objRef={objRef} />;
  } else if (type.includes('umbrella') || type.includes('shade')) {
    RendererComponent = <ProceduralUmbrella object={object} isSelected={isSelected} objRef={objRef} />;
  } else {
    RendererComponent = <TypedPlaceholder object={object} isSelected={isSelected} objRef={objRef} isFallback={isFallback} />;
  }

  return (
    <group>
      {RendererComponent}
      {isFallback && <FallbackBadge height={object.dimensions.height} />}
    </group>
  );
}
