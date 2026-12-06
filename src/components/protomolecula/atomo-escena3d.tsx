"use client";

/**
 * Protomolécula · Vista del átomo «Escena 3D (three.js)» (PM1010F1E).
 *
 * three y React-Three-Fiber ya están en el bundle, así que la escena corre en la página
 * (cargada de forma perezosa por `VISTAS_COMPONENTE`), nunca en un iframe. La cámara y la luz
 * siguen a los valores del panel; sin rotación automática se pinta bajo demanda (`frameloop`).
 * Sin WebGL se dice con claridad en vez de enseñar un lienzo vacío.
 *
 * Física Rapier (opcional, apagada por defecto): carga diferida con import dinámico,
 * gravedad cero, cuerpos suaves para los nodos, respeta prefers-reduced-motion.
 */
import { useEffect, useMemo, useRef, useState, Suspense } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { Mesh, PerspectiveCamera } from "three";
import { FORMAS_ESCENA3D, leerEscena3d, posicionLuz3d, type FormaEscena3d, type ValoresEscena3d } from "@/lib/protomolecula/atomos/escena3d";
import type { VistaProps } from "@/lib/protomolecula/registro-atomos";
import { useRapierPhysics, prefersReducedMotion } from "@/components/canvas/rapier-physics";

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

/** Objeto con física Rapier (cuerpo suave, gravedad cero). */
function ObjetoConFisica({ escena, rotacion }: { escena: ValoresEscena3d; rotacion: number }) {
  const malla = useRef<Mesh>(null);
  useFrame((_, delta) => {
    if (!malla.current || rotacion <= 0) return;
    malla.current.rotation.y += delta * rotacion * 0.6;
  });
  return (
    <group rotation={[0.32, 0, 0]}>
      <RigidBody type="dynamic" mass={0.5} linearDamping={0.3} angularDamping={0.8}>
        <Collider shape="ball" args={[0.75]} friction={0.1} restitution={0.3} />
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

/** Objeto sin física (comportamiento original). */
function ObjetoSinFisica({ escena, rotacion }: { escena: ValoresEscena3d; rotacion: number }) {
  const malla = useRef<Mesh>(null);
  useFrame((_, delta) => {
    if (!malla.current || rotacion <= 0) return;
    malla.current.rotation.y += delta * rotacion * 0.6;
  });
  return (
    <group rotation={[0.32, 0, 0]}>
      <mesh ref={malla} scale={escena.escala}>
        <Geometria forma={escena.forma} />
        <meshStandardMaterial
          color={`hsl(${escena.tono}, 72%, 58%)`}
          wireframe={escena.malla}
          roughness={0.35}
          metalness={0.15}
        />
      </mesh>
    </group>
  );
}

/** Componente que renderiza la escena con física (carga diferida). */
function EscenaConFisica({ escena, rotacion }: { escena: ValoresEscena3d; rotacion: number }) {
  const { physics, loading, error, initialize, dispose } = useRapierPhysics({
    gravity: { x: 0, y: 0, z: 0 },
  });

  useEffect(() => {
    if (prefersReducedMotion()) return;
    initialize().catch(() => {});
    return () => dispose();
  }, [initialize, dispose]);

  if (loading) {
    return (
      <group>
        <mesh>
          <Geometria forma={escena.forma} />
          <meshStandardMaterial color="hsl(0, 0%, 50%)" wireframe opacity={0.5} transparent />
        </mesh>
      </group>
    );
  }

  if (error || !physics) {
    return <ObjetoSinFisica escena={escena} rotacion={rotacion} />;
  }

  // Importar Physics dinámicamente solo cuando se necesite.
  const Physics = physics.Physics;
  if (!Physics) {
    return <ObjetoSinFisica escena={escena} rotacion={rotacion} />;
  }

  return (
    <Physics world={physics.world} timestep={1 / 60} substeps={4}>
      <ObjetoConFisica escena={escena} rotacion={rotacion} />
    </Physics>
  );
}

export default function VistaEscena3d({ atomoId, valores }: VistaProps) {
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [reducido, setReducido] = useState(false);
  const [physicsEnabled, setPhysicsEnabled] = useState(false);
  const [physicsLoading, setPhysicsLoading] = useState(false);
  const [physicsError, setPhysicsError] = useState<string | null>(null);
  const escena = useMemo(() => leerEscena3d(valores, atomoId), [valores, atomoId]);

  useEffect(() => {
    setWebgl(hayWebgl());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const aplicar = () => setReducido(mq.matches);
    aplicar();
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, []);

  if (webgl === null) {
    return <p role="status" className="p-3 text-sm text-muted-foreground">{COMPROBANDO}</p>;
  }
  if (!webgl) {
    return <p role="status" className="p-3 text-sm text-muted-foreground">{SIN_WEBGL}</p>;
  }

  const rotacion = reducido ? 0 : escena.rotacion;
  const [lx, ly, lz] = posicionLuz3d(escena.angulo);

  const ObjetoRender = physicsEnabled ? EscenaConFisica : ObjetoSinFisica;

  return (
    <div className="relative h-full min-h-64 w-full overflow-hidden rounded-md border bg-background">
      <div className="absolute top-2 right-2 z-10 flex items-center gap-2">
        <Button
          size="sm"
          variant={physicsEnabled ? "default" : "outline"}
          onClick={() => {
            if (prefersReducedMotion()) {
              setPhysicsError("Movimiento reducido activado: física desactivada");
              return;
            }
            setPhysicsEnabled((p) => !p);
          }}
          disabled={physicsLoading}
          className="gap-1.5 bg-black/50 backdrop-blur-sm"
          title={physicsEnabled ? "Desactivar física" : "Activar física (carga diferida)"}
        >
          {physicsLoading ? (
            <span className="animate-spin">⏳</span>
          ) : physicsEnabled ? (
            <span>⚡</span>
          ) : (
            <span>🧠</span>
          )}
          <span className="hidden sm:inline">{physicsEnabled ? "Física: ON" : "Física"}</span>
        </Button>
      </div>
      <Canvas
        role="img"
        aria-label={`Escena 3D de la forma ${escena.forma}; formas disponibles: ${FORMAS_ESCENA3D.join(", ")}`}
        className="!absolute inset-0 cursor-grab"
        camera={{ position: [0, escena.distancia * 0.45, escena.distancia], fov: escena.fov, near: 0.05, far: 200 }}
        dpr={[1, 2]}
        frameloop={rotacion > 0 || physicsEnabled ? "always" : "demand"}
        gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      >
        <Camara fov={escena.fov} distancia={escena.distancia} />
        <ambientLight intensity={0.3} />
        <directionalLight position={[lx, ly, lz]} intensity={escena.luz} />
        <ObjetoRender escena={escena} rotacion={rotacion} />
        <OrbitControls enableDamping={!reducido} minDistance={0.6} maxDistance={40} />
      </Canvas>
      {physicsError && (
        <div className="absolute bottom-2 left-2 z-10 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          {physicsError}
        </div>
      )}
    </div>
  );
}
