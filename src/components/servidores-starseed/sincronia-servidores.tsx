"use client";

/** Mantiene al día lo que vive en un servidor StarSeed mientras StarSeed OS está abierto (SEM1224). */
import { useEffect } from "react";
import { useLugares } from "@/lib/servidores-starseed/lugares";

const CADA_MS = 30_000;

export default function SincroniaServidores() {
  const hay = Object.keys(useLugares()).length > 0;
  useEffect(() => {
    if (!hay) return;
    let ocupado = false;
    const pasada = async () => {
      if (ocupado || document.visibilityState !== "visible") return;
      ocupado = true;
      try {
        const { sincronizarLoQueToque } = await import("@/lib/servidores-starseed/alojar");
        // Con varias pestañas abiertas trabaja una sola.
        if (navigator.locks) await navigator.locks.request("starseed-servidores", { ifAvailable: true }, async (c) => { if (c) await sincronizarLoQueToque(); });
        else await sincronizarLoQueToque();
      } catch { /* cada sincronía ya deja anotado su fallo */ } finally { ocupado = false; }
    };
    const primera = setTimeout(() => void pasada(), 5_000), t = setInterval(() => void pasada(), CADA_MS);
    document.addEventListener("visibilitychange", pasada);
    return () => { clearTimeout(primera); clearInterval(t); document.removeEventListener("visibilitychange", pasada); };
  }, [hay]);
  return null;
}
