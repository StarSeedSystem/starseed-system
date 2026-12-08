"use client";

import { useCallback, useState } from "react";

type PhysicsState = {
  enabled: boolean;
  loading: boolean;
  error: string | null;
};

export function useRapierPhysics(): PhysicsState {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enable = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { useRapier } = await import("@react-three/rapier");
      setEnabled(true);
      setLoading(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error loading rapier";
      setError(msg);
      setLoading(false);
    }
  }, []);

  const disable = useCallback(() => {
    setEnabled(false);
  }, []);

  return { enabled, loading, error, enable, disable };
}