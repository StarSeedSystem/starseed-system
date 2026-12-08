"use client";

// src/components/canvas/rapier-wrapper.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Envoltorio cliente con importación dinámica de @react-three/rapier (sin SSR).
// El WASM y el motor de físicas solo se cargan cuando el usuario activa «Físicas».
// ─────────────────────────────────────────────────────────────────────────────

import { ComponentType, ReactNode, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

export type RapierPhysicsProps = {
  children: ReactNode;
  gravity?: [number, number, number];
  paused?: boolean;
};

export function RapierWrapper({
  children,
  gravity = [0, 0, 0],
  paused = false,
}: RapierPhysicsProps) {
  const [PhysicsComponent, setPhysicsComponent] = useState<ComponentType<any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    import("@react-three/rapier")
      .then((mod) => {
        if (!active) return;
        setPhysicsComponent(() => mod.Physics);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Error cargando físicas Rapier");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-fuchsia-400" />
        <span>Cargando motor de físicas Rapier…</span>
      </div>
    );
  }

  if (error || !PhysicsComponent) {
    return <>{children}</>;
  }

  return (
    <PhysicsComponent gravity={gravity} paused={paused}>
      {children}
    </PhysicsComponent>
  );
}

export default RapierWrapper;
