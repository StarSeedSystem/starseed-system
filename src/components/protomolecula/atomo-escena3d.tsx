"use client";

/**
 * Protomolécula · Vista del átomo «Escena 3D (three.js)» (PM1010F1E).
 *
 * three y React-Three-Fiber ya están en el bundle, así que la escena corre en la página
 * (cargada de forma perezosa por `VISTAS_COMPONENTE`), nunca en un iframe. La cámara y la luz
 * siguen a los valores del panel; sin rotación automática se pinta bajo demanda (`frameloop`).
 * Sin WebGL se dice con claridad en vez de enseñar un lienzo vacío.
 *
 * Físicas Rapier (opcional, apagado por defecto): cuerpos suaves para el objeto,
 * gravedad cero, respeta prefers-reduced-motion.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { Mesh, PerspectiveCamera } from "three";
import { FORMAS_ESCENA3D, leerEscena3d, posicionLuz3d, type FormaEscena3d, type ValoresEscena3d } from "@/lib/protomolecula/atomos/escena3d";
import type { VistaProps } from "@/lib/protomolecula/registro-atomos";
import { RapierPhysics, RapierRigidBody, RapierCollider } from "@/lib/physics";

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

/** Colisionador suave (soft body) para la forma del átomo. */
function SoftBodyCollider({ forma }: { forma: FormaEscena3d }) {
  if (forma === "esfera") {
    return <RapierCollider shape="ball" args={[0.75]} restitution={0.3} friction={0.5} density={0.1} />;
  }
  if (forma === "toroide") {
    return <RapierCollider shape="capsule" args={[0.55, 0.22]} restitution={0.3} friction={0.5} density={0.1} />;
  }
  return <RapierCollider shape="cuboid" args={[0.5, 0.5, 0.5]} restitution={0.3} friction={0.5} density={0.1} />;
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
function Objeto({ escena, rotacion }: { escena: ValoresEscena3d; rotacion: number }) {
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

export default function VistaEscena3d({ atomoId, valores }: VistaProps) {
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [reducido, setReducido] = useState(false);
  const [physicsEnabled, setPhysicsEnabled] = useState(false);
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

  const ContenidoEscena = () => (
    <>
      <Camara fov={escena.fov} distancia={escena.distancia} />
      <ambientLight intensity={0.3} />
      <directionalLight position={[lx, ly, lz]} intensity={escena.luz} />
      {physicsEnabled && !reducido ? (
        <RapierPhysics gravity={[0, 0, 0]} timeStep={1 / 60} subSteps={2}>
          <RapierRigidBody type="dynamic" mass={1} position={[0, 0, 0]}>
            <Objeto escena={escena} rotacion={rotacion} />
            <SoftBodyCollider forma={escena.forma} />
          </RapierRigidBody>
        </RapierPhysics>
      ) : (
        <Objeto escena={escena} rotacion={rotacion} />
      )}
      <OrbitControls enableDamping={!reducido} minDistance={0.6} maxDistance={40} />
    </>
  );

  return (
    <div className="relative h-full min-h-64 w-full overflow-hidden rounded-md border bg-background">
      <div className="absolute top-2 right-2 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (reducido) return;
            setPhysicsEnabled((prev) => !prev);
          }}
          disabled={reducido}
          title={reducido ? "Desactivado: prefers-reduced-motion" : physicsEnabled ? "Desactivar físicas Rapier" : "Activar físicas Rapier (cuerpos suaves, gravedad cero)"}
          className={`rounded px-2 py-1 text-xs transition-colors ${
            physicsEnabled
              ? "bg-fuchsia-600 text-white hover:bg-fuchsia-500"
              : "bg-white/10 text-white/70 hover:bg-white/20"
          } ${reducido ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
        >
          Físicas
        </button>
        {reducido && (
          <span className="text-[10px] text-amber-300/80" title="prefers-reduced-motion activo">
            ⚠ movimiento reducido
          </span>
        )}
      </div>
      <Canvas
        role="img"
        aria-label={`Escena 3D de la forma ${escena.forma}; formas disponibles: ${FORMAS_ESCENA3D.join(", ")}`}
        className="!absolute inset-0 cursor-grab"
        camera={{ position: [0, escena.distancia * 0.45, escena.distancia], fov: escena.fov, near: 0.05, far: 200 }}
        dpr={[1, 2]}
        frameloop={rotacion > 0 ? "always" : "demand"}
        gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      >
        <ContenidoEscena />
      </Canvas>
    </div>
  );
}
