"use client";

/**
 * perf-gate — compuertas de rendimiento para los fondos del OS.
 * ----------------------------------------------------------------------------
 * `<PerfController/>` fija `data-perf` en <html> al montar y cuando cambia el
 * modo. `<PerfHeavyOnly>` solo renderiza sus hijos (fondos WebGL/Spline/iframe)
 * cuando el dispositivo NO está en modo eco → los móviles de gama baja dejan de
 * montar 6 capas pesadas. Tampoco los monta en un nodo sin pantalla mientras
 * nadie la esté controlando o compartiendo (CAP1125D).
 * `<PerfStaticBackdrop/>` es el fondo cristalino estático (bonito, del tema
 * StarSeed) que se muestra siempre por debajo.
 */

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAppearance } from "@/context/appearance-context";
import { ajusteDeCapa, estiloTextura, normalizarCapa } from "@/lib/appearance/capa-fondo";
import { telonDe } from "@/lib/appearance/telon-fondo";
import {
  applyPerf,
  aplicarModoElegidoAlArrancar,
  allowHeavyFx,
  energiaActualMedida,
  inicializarAutoRendimiento,
  PERF_CHANGED_EVENT,
  type PerfApplied,
} from "@/lib/perf/device-tier";
import { topeFpsSinPantalla } from "@/lib/perf/modo-rendimiento";
import { leerVisita } from "@/lib/malla/internet-gratuito/ventana-web";
import { arrancarCensoSiNativa } from "@/lib/perf/censo-arranque";

// DIR1125H: en la app nativa el censo de tiempo se pone al cargar este módulo, antes de montar nada. En la web no hace nada.
arrancarCensoSiNativa();

/** Fija data-perf y lo re-evalúa al cambiar el modo o el tamaño de ventana. */
export function PerfController() {
  useEffect(() => {
    applyPerf();
    // DIR1125I (decisión de Alex, 25-11): el modo elegido a mano se aplica al arrancar; antes «eficiente» se quedaba en «eco» tras recargar.
    aplicarModoElegidoAlArrancar();
    void inicializarAutoRendimiento();
    const onChange = () => applyPerf();
    window.addEventListener(PERF_CHANGED_EVENT, onChange);
    window.addEventListener("resize", onChange);
    let mq: MediaQueryList | null = null;
    try {
      mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", onChange);
    } catch {
      /* noop */
    }
    return () => {
      window.removeEventListener(PERF_CHANGED_EVENT, onChange);
      window.removeEventListener("resize", onChange);
      try { mq?.removeEventListener("change", onChange); } catch { /* */ }
    };
  }, []);
  return null;
}

/** Renderiza los fondos pesados SOLO si el dispositivo los tolera. */
/**
 * Rutas de CONSOLA: herramientas de trabajo, no escaparate. Genesis se abre
 * mientras los agentes escriben, y en una máquina de 8 GB cada fondo WebGL le quita sitio
 * a un agente. Aquí no se monta ninguna capa pesada.
 */
const RUTAS_CONSOLA = ["/genesis", "/metagenesis", "/mando"];

/**
 * CAP1125D · en un nodo Linux sin monitor conectado no se montan adornos pesados:
 * nadie los ve y gastan GPU/CPU. Se exceptúa cuando hay control remoto o
 * transmisión viva (quien mira SÍ ve la pantalla), la misma regla que aplica el
 * tope de 1 cuadro/s. Solo tiempo de ejecución: no toca diseños ni ajustes.
 */
export function PerfHeavyOnly({ children }: { children: React.ReactNode }) {
  const ruta = usePathname();
  // En la ventana del Wi-Fi gratuito (/internet desde un nodo) tampoco: gastarían el internet que presta un vecino.
  const [heavy, setHeavy] = useState(false); // SSR/primer paint: nada pesado
  useEffect(() => {
    const evaluate = () => setHeavy(allowHeavyFx() && !(window.location.pathname === "/internet" && leerVisita(window.location.hash)) && topeFpsSinPantalla(energiaActualMedida()) <= 0);
    evaluate();
    window.addEventListener(PERF_CHANGED_EVENT, evaluate);
    return () => window.removeEventListener(PERF_CHANGED_EVENT, evaluate);
  }, [ruta]);
  if (RUTAS_CONSOLA.some((r) => ruta?.startsWith(r))) return null;
  if (!heavy) return null;
  return <>{children}</>;
}

/** El telón de StarSeed; también lo usa el salvapantallas debajo del fondo. */
export const TELON =
  "radial-gradient(120% 90% at 15% 10%, color-mix(in srgb, var(--primary, #7C3AED) 22%, transparent), transparent 55%)," +
  "radial-gradient(120% 100% at 85% 20%, color-mix(in srgb, #06B6D4 18%, transparent), transparent 55%)," +
  "radial-gradient(140% 120% at 50% 100%, color-mix(in srgb, #DC143C 12%, transparent), transparent 60%)," +
  "linear-gradient(180deg, #0A0712, #070510)";

/**
 * Fondo cristalino estático StarSeed: gradiente vivo por CSS (sin coste de GPU
 * continuo), siempre presente. Usa variables del tema para casar con la marca.
 * Si la persona eligió un color, un degradado o una imagen, pinta eso (`telonDe`).
 */
export function PerfStaticBackdrop() {
  const { config } = useAppearance();
  const [applied, setApplied] = useState<PerfApplied>("high");
  useEffect(() => {
    const evaluate = () => {
      try {
        const v = document.documentElement.getAttribute("data-perf");
        setApplied((v as PerfApplied) || "high");
      } catch { /* */ }
    };
    evaluate();
    window.addEventListener(PERF_CHANGED_EVENT, evaluate);
    return () => window.removeEventListener(PERF_CHANGED_EVENT, evaluate);
  }, []);

  const { background } = config;
  const { propio, detras } = telonDe(background);
  const capa = normalizarCapa(background.capa);
  const textura = estiloTextura(capa);
  const delante = ajusteDeCapa(background.type) === "opacidad";
  // En eco no animamos; en mid/high un latido lento y barato (opacidad).
  const telon = {
    background: TELON,
    animation: applied === "eco" || !capa.latido ? "none" : "ssPerfBreathe 14s ease-in-out infinite",
  };
  const animacion = background.animation;

  return (
    <>
      {propio ? (
        <div
          aria-hidden
          data-telon="elegido"
          className={`fixed inset-0 -z-20 pointer-events-none${animacion && animacion !== "none" ? ` animate-bg-${animacion}` : ""}`}
          style={propio}
        />
      ) : delante ? (
        <>
          {/* Con la capa aclarada, el telón sigue debajo de la escena por si no carga o no se monta. */}
          {capa.opacidad < 1 && (
            <div aria-hidden data-telon="fondo" className="fixed inset-0 -z-[60] pointer-events-none" style={{ background: TELON }} />
          )}
          <div aria-hidden data-telon="base" className="fixed inset-0 -z-20 pointer-events-none" style={{ opacity: capa.opacidad }}>
            <div className="absolute inset-0" style={telon} />
          </div>
        </>
      ) : (
        <div
          aria-hidden
          data-telon={detras ? "detras" : "base"}
          className={`fixed inset-0 pointer-events-none ${detras ? "-z-[45]" : "-z-20"}`}
          style={telon}
        />
      )}
      {/* -9: por encima de cualquier fondo base y por debajo de las capas de la persona, que se montan después. */}
      {!delante && capa.velo > 0 && (
        <div aria-hidden data-telon="velo" className="fixed inset-0 -z-[9] pointer-events-none" style={{ opacity: capa.velo }}>
          <div className="absolute inset-0" style={telon} />
        </div>
      )}
      {textura && <div aria-hidden data-telon="textura" className="fixed inset-0 -z-[9] pointer-events-none" style={textura} />}
    </>
  );
}
