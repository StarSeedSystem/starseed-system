"use client";

/** Un ajuste pequeño que viaja con la cuenta: se guarda en este aparato y `settings-sync` lo lleva a los demás. */
import { useMemo, useSyncExternalStore } from "react";
import { safeGet, safeSet } from "@/lib/safe-storage";

export function ajusteDeCuenta<T>(clave: string, evento: string, normalizar: (x: unknown) => T) {
  const crudo = () => safeGet(clave) ?? "";
  const abrir = (t: string): T => {
    try { return normalizar(t ? JSON.parse(t) : null); } catch { return normalizar(null); }
  };
  const escuchar = (f: () => void) => {
    window.addEventListener(evento, f);
    window.addEventListener("storage", f);
    return () => { window.removeEventListener(evento, f); window.removeEventListener("storage", f); };
  };
  return {
    leer: () => abrir(crudo()),
    guardar: (v: T) => { safeSet(clave, JSON.stringify(v)); window.dispatchEvent(new Event(evento)); },
    useValor: (): T => {
      const t = useSyncExternalStore(escuchar, crudo, () => "");
      return useMemo(() => abrir(t), [t]);
    },
  };
}
export const esObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
