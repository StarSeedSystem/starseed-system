"use client";

import { HistorialProvider as HistorialContextProvider } from "./historial-context";

export function HistorialProvider({ children }: { children: React.ReactNode }) {
  return <HistorialContextProvider>{children}</HistorialContextProvider>;
}
