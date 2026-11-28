"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Stars, Html } from "@react-three/drei";
import type { Object3D, Group, Mesh, Points, BufferGeometry, Material, Color } from "three";
import { Vector3, SphereGeometry, MeshBasicMaterial, PointsMaterial, AdditiveBlending, BufferAttribute, Euler, Quaternion } from "three";
import { cn } from "@/lib/utils";
import type { Grafo4D, Nodo } from "@/lib/ramas4d/modelo";

const RADIO_BASE = 15;
const DISTANCIA_MIN = 8;
const DISTANCIA_MAX = 200;
const NUM_ESTRELLAS_FONDO = 2000;

interface NodoConPosicion extends Nodo {
  posicion: Vector3;
  velocidad: Vector3;
  objeto?: Object3D;
  etiqueta?: string;
}

interface Multiverso5DCanvasProps {
  grafo: Grafo4D;
  nodoCentral: Nodo | null;
  reducido: boolean;
  velocidadTiempo: number;
  tiempoActual: number;
  alSeleccionarNodo: (nodo: Nodo) => void;
  modoVuelo: boolean;
}

function hayWebgl(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const lienzo = document.createElement("canvas");
    return Boolean(lienzo.getContext("webgl2") ?? lienzo.getContext("webgl"));
  } catch {
    return false;
  }
}

function colorDesdePeso(peso: number): number {
  const h = 200 + (1 - peso) * 120;
  return new Color(`hsl(${h}, 70%, ${50 + peso * 30}%)`).getHex();
}

function colorDesdeCapas(capas: string[]): number {
  const colores: Record<string, number> = {
    educacion: 0x00bfff,
    cerebros: 0xbf00ff,
    creacion: 0xffd700,
    politica: 0xff4444,
    cultura: 0x00ff88,
    ia: 0x00ffff,
    metagenesis: 0xff00ff,
  };
  for (const capa of capas) {
    if (colores[capa]) return colores[capa];
  }
  return 0x888888;
}

function formaDesdeTipo(tipo: string): "esfera" | "cubo" | "toroide" | "octaedro" | "icosaedro" {
  const formas: Record<string, "esfera" | "cubo" | "toroide" | "octaedro" | "icosaedro"> = {
    neurona: "esfera",
    cerebro: "esfera",
    carpeta: "cubo",
    archivo: "octaedro",
    memoria: "icosaedro",
    publicacion: "toroide",
    entidad: "octaedro",
    propuesta: "toroide",
    leccion: "icosaedro",
    obra: "octaedro",
    agente: "toroide",
    bot: "toroide",
    habilidad: "icosaedro",
    conector: "octaedro",
    proceso: "toroide",
    proyecto: "esfera",
    capa: "cubo",
    ola: "toroide",
    tarea: "icosaedro",
  };
  return formas[tipo] ?? "esfera";
}

function geometriaParaForma(forma: string, tamano: number): BufferGeometry {
  switch (forma) {
    case "cubo":
      return new (require("three").BoxGeometry)(tamano, tamano, tamano);
    case "toroide":
      return new (require("three").TorusGeometry)(tamano * 0.6, tamano * 0.25, 16, 32);
    case "octaedro":
      return new (require("three").OctahedronGeometry)(tamano, 0);
    case "icosaedro":
      return new (require("three").IcosahedronGeometry)(tamano, 0);
    case "esfera":
    default:
      return new SphereGeometry(tamano, 16, 12);
  }
}

function NodoEstrella({
  nodo,
  esCentral,
  alClick,
}: {
  nodo: NodoConPosicion;
  esCentral: boolean;
  alClick: (n: Nodo) => void;
}) {
  const meshRef = useRef<Mesh>(null);
  const [sobre, setSobre] = useState(false);
  const tamano = esCentral ? 1.2 : Math.max(0.3, Math.min(1.5, nodo.peso * 1.2));
  const forma = formaDesdeTipo(nodo.tipo);
  const color = colorDesdeCapas(nodo.capas);
  const geometria = useMemo(() => geometriaParaForma(forma, tamano), [forma, tamano]);

  useFrame((_, delta) => {
    if (!meshRef.current || esCentral) return;
    const rotacion = delta * 0.3 * (sobre ? 2 : 1);
    meshRef.current.rotation.y += rotacion;
    meshRef.current.rotation.x += rotacion * 0.7;
  });

  const manejarClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    alClick(nodo);
  };

  return (
    <group position={nodo.posicion} onClick={manejarClick} onPointerOver={() => setSobre(true)} onPointerOut={() => setSobre(false)}>
      <mesh
        ref={meshRef}
        geometry={geometria}
        scale={esCentral ? 1.5 : 1}
      >
        <meshBasicMaterial
          color={color}
          transparent
          opacity={esCentral ? 1 : 0.8 + (sobre ? 0.2 : 0)}
          wireframe={esCentral || sobre}
        />
      </mesh>
      {esCentral && (
        <mesh geometry={geometria} scale={1.8}>
          <meshBasicMaterial color={color} transparent opacity={0.15} wireframe />
        </mesh>
      )}
      <Html
        position={[0, tamano + 0.5, 0]}
        fullscreen
        prepend
        occlude
        className={cn("pointer-events-none text-[10px] font-medium text-white drop-shadow-[0_0_4px_rgba(0,0,0,0.8)]", sobre && "scale-125")}
      >
        {nodo.titulo.length > 20 ? nodo.titulo.slice(0, 20) + "…" : nodo.titulo}
      </Html>
    </group>
  );
}

import { useRef, useState } from "react";

function AristasGrafo({ aristas, nodos }: { aristas: Multiverso5DCanvasProps["grafo"]["aristas"]; nodos: Map<string, NodoConPosicion> }) {
  const positionsRef = useRef<Float32Array | null>(null);
  const geometryRef = useRef<BufferGeometry | null>(null);

  useEffect(() => {
    const validas = aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a));
    const count = validas.length * 2;
    const positions = new Float32Array(count * 3);

    let i = 0;
    for (const arista of validas) {
      const desde = nodos.get(arista.de)!;
      const hasta = nodos.get(arista.a)!;
      positions[i++] = desde.posicion.x;
      positions[i++] = desde.posicion.y;
      positions[i++] = desde.posicion.z;
      positions[i++] = hasta.posicion.x;
      positions[i++] = hasta.posicion.y;
      positions[i++] = hasta.posicion.z;
    }

    const geometry = new (require("three").BufferGeometry)();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometryRef.current = geometry;
    positionsRef.current = positions;
  }, [aristas, nodos]);

  if (!geometryRef.current) return null;

  return (
    <lineSegments geometry={geometryRef.current}>
      <lineMaterial
        transparent
        opacity={0.15}
        color={0x88aaff}
        linewidth={1}
        dashed={false}
      />
    </lineSegments>
  );
}

const lineMaterial = (props: any) => {
  const { LineMaterial } = require("@react-three/drei");
  return <LineMaterial {...props} />;
};

function FondoEstrellas() {
  const geometryRef = useRef<BufferGeometry | null>(null);

  useEffect(() => {
    const positions = new Float32Array(NUM_ESTRELLAS_FONDO * 3);
    const colors = new Float32Array(NUM_ESTRELLAS_FONDO * 3);
    const sizes = new Float32Array(NUM_ESTRELLAS_FONDO);

    for (let i = 0; i < NUM_ESTRELLAS_FONDO; i++) {
      const radio = 100 + Math.random() * 400;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = radio * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radio * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radio * Math.cos(phi);

      const color = new Color();
      color.setHSL(Math.random() * 0.2 + 0.55, 0.7, 0.6 + Math.random() * 0.3);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = Math.random() * 2 + 0.5;
    }

    const geometry = new (require("three").BufferGeometry)();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    geometry.setAttribute("size", new BufferAttribute(sizes, 1));
    geometryRef.current = geometry;
  }, []);

  return (
    <points geometry={geometryRef.current}>
      <pointsMaterial
        size={1}
        vertexColors
        transparent
        opacity={0.6}
        sizeAttenuation
      />
    </points>
  );
}

function CentroGalaxia({ nodoCentral }: { nodoCentral: Nodo | null }) {
  const meshRef = useRef<Mesh>(null);

  useFrame((_, delta) => {
    if (!meshRef.current || !nodoCentral) return;
    meshRef.current.rotation.y += delta * 0.05;
    meshRef.current.rotation.x += delta * 0.02;
  });

  if (!nodoCentral) return null;

  const color = colorDesdeCapas(nodoCentral.capas);
  const tamano = 2.5;

  return (
    <group position={[0, 0, 0]}>
      <mesh ref={meshRef} scale={tamano}>
        <sphereGeometry args={[1, 32, 24]} />
        <meshBasicMaterial color={color} transparent opacity={0.3} wireframe />
      </mesh>
      <mesh ref={meshRef} scale={tamano * 0.7}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} />
      </mesh>
      <Html position={[0, -tamano - 1, 0]} fullscreen prepend className="pointer-events-none text-xs font-medium text-primary drop-shadow-[0_0_4px_rgba(0,0,0,0.8)]">
        {nodoCentral.titulo} ★
      </Html>
    </group>
  );
}

export function Multiverso5DCanvas({
  grafo,
  nodoCentral,
  reducido,
  velocidadTiempo,
  tiempoActual,
  alSeleccionarNodo,
  modoVuelo,
}: Multiverso5DCanvasProps) {
  const [nodosConPosicion, setNodosConPosicion] = useState<Map<string, NodoConPosicion>>(new Map());
  const [webglDisponible, setWebglDisponible] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setWebglDisponible(hayWebgl());
  }, []);

  useEffect(() => {
    if (!webglDisponible) return;

    const nodosArray = Array.from(grafo.nodos.values());
    const nuevosNodos = new Map<string, NodoConPosicion>();

    const nodosRaiz = nodosArray.filter((n) => !grafo.aristas.some((a) => a.a === n.id && a.tipo === "contiene"));
    const indiceCentral = nodoCentral ? nodosArray.findIndex((n) => n.id === nodoCentral.id) : 0;

    for (let i = 0; i < nodosArray.length; i++) {
      const nodo = nodosArray[i];
      let theta: number, phi: number, radio: number;

      if (nodo.id === nodoCentral?.id) {
        theta = 0;
        phi = Math.PI / 2;
        radio = 0;
      } else if (nodosRaiz.includes(nodo)) {
        const idx = nodosRaiz.indexOf(nodo);
        theta = (idx / Math.max(1, nodosRaiz.length)) * Math.PI * 2;
        phi = Math.PI / 2 + (Math.random() - 0.5) * 0.5;
        radio = RADIO_BASE * 2 + Math.random() * RADIO_BASE;
      } else {
        const padre = grafo.aristas.find((a) => a.a === nodo.id && a.tipo === "contiene");
        const nodoPadre = padre ? nodosConPosicion.get(padre.de) : null;
        if (nodoPadre) {
          theta = Math.atan2(nodoPadre.posicion.z, nodoPadre.posicion.x) + (Math.random() - 0.5) * 1.5;
          phi = Math.PI / 2 + (Math.random() - 0.5) * 0.8;
          radio = nodoPadre.posicion.length() + RADIO_BASE * 0.5 + Math.random() * RADIO_BASE * 0.5;
        } else {
          theta = Math.random() * Math.PI * 2;
          phi = Math.acos(2 * Math.random() - 1);
          radio = RADIO_BASE + Math.random() * RADIO_BASE * 3;
        }
      }

      const x = radio * Math.sin(phi) * Math.cos(theta);
      const y = radio * Math.cos(phi);
      const z = radio * Math.sin(phi) * Math.sin(theta);

      nuevosNodos.set(nodo.id, {
        ...nodo,
        posicion: new Vector3(x, y, z),
        velocidad: new Vector3(0, 0, 0),
      });
    }

    setNodosConPosicion(nuevosNodos);
  }, [grafo, nodoCentral, webglDisponible]);

  useFrame((_, delta) => {
    if (reducido || !webglDisponible) return;

    const dt = delta * velocidadTiempo;

    for (const nodo of nodosConPosicion.values()) {
      if (nodo.id === nodoCentral?.id) continue;

      const fuerza = new Vector3();
      const distancia = nodo.posicion.length();

      if (distancia > 0.1) {
        const direccion = nodo.posicion.clone().normalize();
        const gravedad = 0.5 / (distancia * distancia);
        fuerza.add(direccion.multiplyScalar(-gravedad));
      }

      for (const otro of nodosConPosicion.values()) {
        if (otro.id === nodo.id) continue;
        const diff = nodo.posicion.clone().sub(otro.posicion);
        const d = diff.length();
        if (d > 0.5 && d < 10) {
          fuerza.add(diff.normalize().multiplyScalar(0.1 / d));
        }
      }

      nodo.velocidad.add(fuerza.multiplyScalar(dt));
      nodo.velocidad.multiplyScalar(0.98);
      nodo.posicion.add(nodo.velocidad.clone().multiplyScalar(dt));
    }
  }, [reducido, velocidadTiempo, webglDisponible, nodoCentral]);

  if (!webglDisponible) {
    return null;
  }

  const aristasArray = Array.from(grafo.aristas);

  return (
    <Canvas
      ref={canvasRef}
      role="img"
      aria-label={`Multiverso 5D: ${grafo.nodos.size} nodos, ${aristasArray.length} conexiones. Perspectiva centrada en ${nodoCentral?.titulo ?? "el universo"}.`}
      className="absolute inset-0 cursor-grab"
      camera={{ position: [0, 0, 60], fov: 50, near: 0.1, far: 1000 }}
      dpr={[1, 2]}
      frameloop={reducido ? "demand" : "always"}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x0a0f1d, 1);
      }}
    >
      <color attach="background" args={["#0a0f1d"]} />
      <fog attach="fog" args={["#0a0f1d", 50, 300]} />

      <FondoEstrellas />

      <ambientLight intensity={0.3} />
      <directionalLight position={[20, 50, 30]} intensity={0.8} />
      <pointLight position={[-10, 20, -10]} intensity={0.5} color="#00bfff" />
      <pointLight position={[10, -20, 10]} intensity={0.5} color="#bf00ff" />

      <CentroGalaxia nodoCentral={nodoCentral} />

      <AristasGrafo aristas={aristasArray} nodos={nodosConPosicion} />

      {Array.from(nodosConPosicion.values()).map((nodo) => (
        <NodoEstrella
          key={nodo.id}
          nodo={nodo}
          esCentral={nodo.id === nodoCentral?.id}
          alClick={alSeleccionarNodo}
        />
      ))}

      <OrbitControls
        enableDamping={!reducido}
        minDistance={DISTANCIA_MIN}
        maxDistance={DISTANCIA_MAX}
        enablePan={true}
        autoRotate={false}
        dampingFactor={0.05}
      />
    </Canvas>
  );
}

export default Multiverso5DCanvas;