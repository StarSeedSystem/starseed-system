"use client";
/**
 * @react-three/rapier envoltorio con carga diferida.
 * El motor de físicas de Rapier es grande (WASM). Se carga solo si `activar` es true.
 */
import { Suspense, lazy } from "react";

const RapierPhysics = lazy(() => import("@react-three/rapier").then((m) => ({ default: m.Physics })));

export function RapierWrapper({ children, activar }: { children: React.ReactNode; activar: boolean }) {
  if (!activar) return <>{children}</>;
  return (
    <Suspense fallback={null}>
      <RapierPhysics>{children}</RapierPhysics>
    </Suspense>
  );
}
