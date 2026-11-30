"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { onQuantumOrbParams } from "@/lib/aurora/quantum-orb-bus";
import type { QuantumOrbParams } from "@/lib/aurora/quantum-orb-theme";

interface QuantumOrbParamsContextValue {
  params: QuantumOrbParams;
}

const QuantumOrbParamsContext = createContext<QuantumOrbParamsContextValue | null>(null);

const DEFAULT_PARAMS: QuantumOrbParams = {
  turbulence: 0.35,
  spikiness: 0.4,
  symmetry: 0.6,
  hueShift: 0.5,
  breath: 0.5,
};

export function QuantumOrbParamsProvider({ children }: { children: ReactNode }) {
  const [params, setParams] = useState<QuantumOrbParams>(DEFAULT_PARAMS);

  useEffect(() => {
    const unsub = onQuantumOrbParams((p) => {
      setParams((prev: QuantumOrbParams) => ({ ...prev, ...p }));
    });
    return unsub;
  }, []);

  return (
    <QuantumOrbParamsContext.Provider value={{ params }}>
      {children}
    </QuantumOrbParamsContext.Provider>
  );
}

export function useQuantumOrbParams(): QuantumOrbParams {
  const ctx = useContext(QuantumOrbParamsContext);
  if (!ctx) {
    return DEFAULT_PARAMS;
  }
  return ctx.params;
}