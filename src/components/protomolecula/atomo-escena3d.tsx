"use client";

/**
 * Protomolécula · Vista del átomo «Escena 3D (three.js)» (PM1010F1E).
 *
 * three y React-Three-Fiber ya están en el bundle, así que la escena corre en la página
 * (cargada de forma perezosa por `VISTAS_COMPONENTE`), nunca en un iframe. La cámara y la luz
 * siguen a los valores del panel; sin rotación automática se pinta bajo demanda (`frameloop`).
 * Sin WebGL se dice con claridad en vez de enseñar un lienzo vacío.
 *
 * Soltar una foto encima abre «Crear en 3D» (Pixal3D y respaldo) con ella puesta: el diálogo elige cómo
 * funcionar en cada aparato, y nada se envía ni se descarga hasta que la persona pulsa «Generar».
 */
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import dynamic from "next/dynamic";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { Mesh, PerspectiveCamera } from "three";
import { FORMAS_ESCENA3D, leerEscena3d, posicionLuz3d, type FormaEscena3d, type ValoresEscena3d } from "@/lib/protomolecula/atomos/escena3d";
import type { VistaProps } from "@/lib/protomolecula/registro-atomos";
import { usePhysicsToggle, PhysicsCanvas, RigidBody, Collider } from "@/components/canvas/physics/rapier-wrapper";
import { Cpu } from "lucide-react";
import { Button } from "@/components/ui/button";

const Generar3D = dynamic(() => import("@/components/avatares/generar-3d").then((m) => m.Generar3D), { ssr: false });
const RigAutomatico = dynamic(() => import("@/components/avatares/rig-automatico").then((m) => m.RigAutomatico), { ssr: false });
const TIPOS_FOTO = ["image/png", "image/jpeg", "image/webp"];

const COMPROBANDO = "Comprobando si este dispositivo puede dibujar 3D…";
const SIN_WEBGL = "Este navegador no ofrece WebGL: la escena 3D no se puede dibujar. Prueba otro navegador o activa la aceleración gráfica.";

/** ¿Hay WebGL en este dispositivo? Solo se llama en el cliente, nunca durante el render del servidor. */
function hayWebgl(): boolean {
  try {
    const lienzo = document.createElement("canvas");
    return Boolean(lienzo.getContext("webgl2") ?? lienzo.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Mantiene la cámara del lienzo en el encuadre que piden los parámetros. */
function Camara({ fov, distancia }: { fov: number; distancia: number }) {
  const camara = useThree((s) => s.camera);
  const invalidar = useThree((s) => s.invalidate);
  useEffect(() => {
    const c = camara as PerspectiveCamera;
    c.fov = fov;
    c.position.set(0, distancia * 0.45, distancia);
    c.lookAt(0, 0, 0);
    c.updateProjectionMatrix();
    invalidar();
  }, [camara, fov, distancia, invalidar]);
  return null;
}

function Geometria({ forma }: { forma: FormaEscena3d }) {
  if (forma === "esfera") return <sphereGeometry args={[0.75, 48, 32]} />;
  if (forma === "toroide") return <torusGeometry args={[0.55, 0.22, 24, 64]} />;
  return <boxGeometry args={[1, 1, 1]} />;
}

/** El objeto: forma, escala, tono y malla de alambre; gira solo si hay rotación automática. */
function Objeto({ escena, rotacion, physicsEnabled }: { escena: ValoresEscena3d; rotacion: number; physicsEnabled: boolean }) {
  const malla = useRef<Mesh>(null);
  useFrame((_, delta) => {
    if (!malla.current || rotacion <= 0) return;
    malla.current.rotation.y += delta * rotacion * 0.6;
  });

  const shape = escena.forma === "esfera" ? "ball" : escena.forma === "toroide" ? "capsule" : "cuboid";
  const args = escena.forma === "esfera" ? [0.75] : escena.forma === "toroide" ? [0.55, 0.22] : [1, 1, 1];

  return (
    <group rotation={[0.32, 0, 0]}>
      <RigidBody enabled={physicsEnabled} type="dynamic" position={[0, 0, 0]} linearDamping={0.1} angularDamping={0.9}>
        <Collider enabled={physicsEnabled} shape={shape} args={args} restitution={0.1} friction={0.5} />
        <mesh ref={malla} scale={escena.escala}>
          <Geometria forma={escena.forma} />
          <meshStandardMaterial
            color={`hsl(${escena.tono}, 72%, 58%)`}
            wireframe={escena.malla}
            roughness={0.35}
            metalness={0.15}
          />
        </mesh>
      </RigidBody>
    </group>
  );
}

export default function VistaEscena3d({ atomoId, valores }: VistaProps) {
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [reducido, setReducido] = useState(false);
  const { enabled: physicsEnabled, setEnabled: setPhysicsEnabled } = usePhysicsToggle(false);
  const [foto, setFoto] = useState<{ url: string; nombre: string } | null>(null);
  const [avisoFoto, setAvisoFoto] = useState<string | null>(null);
  const escena = useMemo(() => leerEscena3d(valores, atomoId), [valores, atomoId]);

  useEffect(() => {
    setWebgl(hayWebgl());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const aplicar = () => setReducido(mq.matches);
    aplicar();
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, []);

  // La foto soltada vive en la memoria del navegador: se libera al cambiarla o al cerrar la escena.
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url); }, [foto]);

  const sobre = (e: DragEvent) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); };
  const soltar = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    e.stopPropagation();
    const archivo = Array.from(e.dataTransfer.files).find((f) => TIPOS_FOTO.includes(f.type));
    setAvisoFoto(archivo ? null : "Para crear un modelo 3D, suelta una foto PNG, JPEG o WebP.");
    if (archivo) setFoto({ url: URL.createObjectURL(archivo), nombre: archivo.name });
  };

  if (webgl === null) {
    return <p role="status" className="p-3 text-sm text-muted-foreground">{COMPROBANDO}</p>;
  }
  if (!webgl) {
    return <p role="status" className="p-3 text-sm text-muted-foreground">{SIN_WEBGL}</p>;
  }

  const rotacion = reducido ? 0 : escena.rotacion;
  const [lx, ly, lz] = posicionLuz3d(escena.angulo);
  return (
    <div data-testid="escena3d" onDragOver={sobre} onDrop={soltar} className="relative h-full min-h-64 w-full overflow-hidden rounded-md border bg-background">
      <div className="absolute bottom-2 left-2 z-10 max-h-[calc(100%-1rem)] max-w-[calc(100%-1rem)] overflow-auto rounded-2xl bg-background/95">
        <Generar3D destino="protomolecula" etiqueta="Crear en 3D desde una foto" imagenInicial={foto ?? undefined} />
        <RigAutomatico />
        {avisoFoto && <p role="status" className="p-2 text-sm text-amber-300">{avisoFoto}</p>}
      </div>
      <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
        <Button
          size="sm"
          variant="outline"
          className={`gap-1.5 ${physicsEnabled ? "bg-fuchsia-500/20 text-fuchsia-300" : "text-white/70"}`}
          onClick={() => setPhysicsEnabled(!physicsEnabled)}
          title={physicsEnabled ? "Desactivar físicas" : "Activar físicas (carga diferida)"}
          aria-pressed={physicsEnabled}
          aria-label={physicsEnabled ? "Físicas activadas" : "Físicas desactivadas"}
        >
          <Cpu className="h-3 w-3" />
          <span className="hidden sm:inline text-xs">Físicas</span>
        </Button>
      </div>
      <PhysicsCanvas enabled={physicsEnabled} gravity={[0, 0, 0]} timeStep={1 / 60}>
        <Canvas
          role="img"
          aria-label={`Escena 3D de la forma ${escena.forma}; formas disponibles: ${FORMAS_ESCENA3D.join(", ")}`}
          className="!absolute inset-0 cursor-grab"
          camera={{ position: [0, escena.distancia * 0.45, escena.distancia], fov: escena.fov, near: 0.05, far: 200 }}
          dpr={[1, 2]}
          frameloop={rotacion > 0 ? "always" : "demand"}
          gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
        >
          <Camara fov={escena.fov} distancia={escena.distancia} />
          <ambientLight intensity={0.3} />
          <directionalLight position={[lx, ly, lz]} intensity={escena.luz} />
          <Objeto escena={escena} rotacion={rotacion} physicsEnabled={physicsEnabled} />
          <OrbitControls enableDamping={!reducido} minDistance={0.6} maxDistance={40} />
        </Canvas>
      </PhysicsCanvas>
    </div>
  );
}
