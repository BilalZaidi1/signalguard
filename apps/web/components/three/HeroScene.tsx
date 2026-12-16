"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/* Brand colours */
const PINK = "#e6428f";
const MINT = "#5fd9b0";
const ICE = "#bfeefa";
const STATES = [
  { color: "#ddb40c", radius: 1.55, speed: 0.55, tilt: 0.35 }, // Pre-Consent
  { color: "#4f86c6", radius: 1.95, speed: -0.42, tilt: -0.5 }, // Reject All
  { color: "#9a3fcf", radius: 2.35, speed: 0.32, tilt: 0.9 }, // Accept All
];

/** Soft studio reflections without loading an HDR file. */
function StudioEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/** An object that floats, grows on hover and spins + bounces when clicked. */
function Playful({
  children,
  position,
  floatSpeed = 1,
  floatAmp = 0.12,
  spin = 0.2,
  phase = 0,
}: {
  children: React.ReactNode;
  position: [number, number, number];
  floatSpeed?: number;
  floatAmp?: number;
  spin?: number;
  phase?: number;
}) {
  const ref = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const kick = useRef(0);

  useFrame((state, dt) => {
    const g = ref.current;
    if (!g) return;
    const t = state.clock.elapsedTime * floatSpeed + phase;
    kick.current = Math.max(0, kick.current - dt * 1.6);
    const bounce = Math.sin((1 - kick.current) * Math.PI) * kick.current * 0.6;
    g.position.y = position[1] + Math.sin(t) * floatAmp + bounce;
    g.rotation.y += dt * (spin + kick.current * 9);
    g.rotation.x = Math.sin(t * 0.7) * 0.15;
    const target = hovered ? 1.12 : 1;
    g.scale.setScalar(THREE.MathUtils.lerp(g.scale.x, target, 0.12));
  });

  return (
    <group
      ref={ref}
      position={position}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = "";
      }}
      onClick={(e) => {
        e.stopPropagation();
        kick.current = 1;
      }}
    >
      {children}
    </group>
  );
}

function Squiggle() {
  const geometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.7, -0.5, 0),
      new THREE.Vector3(-0.35, 0.35, 0.2),
      new THREE.Vector3(0.15, 0.55, -0.1),
      new THREE.Vector3(0.45, 0.05, 0.15),
      new THREE.Vector3(0.1, -0.3, 0),
      new THREE.Vector3(-0.1, 0.05, -0.15),
      new THREE.Vector3(0.35, 0.6, 0.05),
      new THREE.Vector3(0.75, 0.8, 0),
    ]);
    return new THREE.TubeGeometry(curve, 160, 0.14, 24, false);
  }, []);
  return (
    <mesh geometry={geometry} castShadow>
      <meshPhysicalMaterial color={MINT} roughness={0.25} clearcoat={1} clearcoatRoughness={0.15} />
    </mesh>
  );
}

function BerryCluster() {
  // A bumpy sphere made of small spheres, like the video's pink "berry".
  const points = useMemo(() => {
    const pts: [number, number, number][] = [];
    const n = 70;
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = i * Math.PI * (3 - Math.sqrt(5));
      pts.push([Math.cos(th) * r * 0.5, y * 0.5, Math.sin(th) * r * 0.5]);
    }
    return pts;
  }, []);
  return (
    <group>
      <mesh>
        <sphereGeometry args={[0.46, 32, 32]} />
        <meshPhysicalMaterial color="#f7a8cf" roughness={0.5} />
      </mesh>
      {points.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.1, 16, 16]} />
          <meshPhysicalMaterial color="#f6b3d6" roughness={0.45} clearcoat={0.6} />
        </mesh>
      ))}
    </group>
  );
}

/** Three orbiting "signals": one per consent state. */
function ConsentOrbits() {
  const balls = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    STATES.forEach((s, i) => {
      const m = balls.current[i];
      if (!m) return;
      const a = t * s.speed + i * 2.1;
      m.position.set(Math.cos(a) * s.radius, Math.sin(a) * s.radius * Math.sin(s.tilt) * 0.5, Math.sin(a) * s.radius * Math.cos(s.tilt) * 0.5);
    });
  });
  return (
    <group>
      {STATES.map((s, i) => (
        <group key={i}>
          <mesh rotation={[Math.PI / 2 - s.tilt * 0.5, 0, 0]} scale={[1, 1, 1]}>
            <torusGeometry args={[s.radius, 0.008, 8, 160]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.18} />
          </mesh>
          <mesh ref={(m) => { balls.current[i] = m; }}>
            <sphereGeometry args={[0.13, 24, 24]} />
            <meshPhysicalMaterial color={s.color} roughness={0.2} clearcoat={1} emissive={s.color} emissiveIntensity={0.25} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Tilts the whole scene toward the pointer. */
function PointerRig({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const pointer = useRef({ x: 0, y: 0 });
  useEffect(() => {
    // Follow the pointer anywhere on the page, not only over the canvas.
    const onMove = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  useFrame((state) => {
    const g = ref.current;
    if (!g) return;
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, pointer.current.x * 0.45 + Math.sin(state.clock.elapsedTime * 0.2) * 0.1, 0.05);
    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, -pointer.current.y * 0.25, 0.05);
  });
  return <group ref={ref} scale={0.9}>{children}</group>;
}

function Scene() {
  return (
    <>
      <StudioEnvironment />
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, 4, 5]} intensity={1.6} />
      <directionalLight position={[-4, -2, 2]} intensity={0.5} color="#bfe8d4" />
      <PointerRig>
        <ConsentOrbits />
        {/* Pink donut */}
        <Playful position={[0.3, 0.2, 0.2]} spin={0.25}>
          <mesh rotation={[0.25, 0, 0.35]}>
            <torusGeometry args={[0.62, 0.34, 48, 96]} />
            <meshPhysicalMaterial color={PINK} roughness={0.35} clearcoat={1} clearcoatRoughness={0.2} sheen={1} sheenColor="#ffd1ea" />
          </mesh>
        </Playful>
        {/* Mint squiggle */}
        <Playful position={[1.25, -0.95, 0.4]} floatSpeed={1.3} phase={1.2} spin={0.35}>
          <Squiggle />
        </Playful>
        {/* Frosted glass block */}
        <Playful position={[-1.05, -0.75, 0.6]} floatSpeed={0.9} phase={2.4} spin={-0.2}>
          <mesh rotation={[0.3, 0.6, 0.2]}>
            <capsuleGeometry args={[0.32, 0.45, 12, 24]} />
            <meshPhysicalMaterial color={ICE} roughness={0.12} clearcoat={1} clearcoatRoughness={0.05} transparent opacity={0.88} iridescence={0.6} />
          </mesh>
        </Playful>
        {/* Pink berry */}
        <Playful position={[-0.95, 0.95, -0.4]} floatSpeed={1.1} phase={0.6} spin={0.15}>
          <BerryCluster />
        </Playful>
      </PointerRig>
    </>
  );
}

export default function HeroScene({ className = "" }: { className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(Boolean(e?.isIntersecting)), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrap} className={className} aria-hidden="true">
      <Canvas
        dpr={[1, 1.75]}
        camera={{ position: [0, 0, 5.2], fov: 42 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        frameloop={visible && !reduced ? "always" : "demand"}
      >
        <Scene />
      </Canvas>
    </div>
  );
}
