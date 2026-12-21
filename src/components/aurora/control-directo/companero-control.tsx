"use client";

/**
 * Anfitrión del control directo en pantalla: la caja y el compañero, más la vigilancia de la persona
 * mientras Astraura actúa (Esc dos veces para; teclado o ratón de la persona pausan: «tu entrada gana»).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallClient/InputTap.swift` (solo escucha, nunca traga eventos),
 * `app/Sources/FreefallCore/Safety.swift` (`KillSwitch`: Esc Esc en 1 s, siempre activo;
 * `InputArbiter` y Pointer tolerance «Standard»: 3 movimientos en 0,25 s) e `InjectedInput.swift`
 * (los eventos sintéticos no cuentan como de la persona).
 *
 * Se monta una vez en el layout raíz. Lo abren el orbe y el dock (`abrirControlDirecto`).
 */

import { useEffect, useRef, useSyncExternalStore } from "react";
import { controlDirectoUI, type ControladorControlUI } from "@/lib/control-directo/control-ui";
import { leerAjustesControl } from "@/lib/control-directo/perfil";
import { esSuperficiePropia } from "@/lib/control-directo/tabla-elementos";
import { Companero } from "./companero";
import { CompaneroCaja, esEntradaReal } from "./companero-caja";
import { debePausar, setUltimaAccionAgente } from "@/lib/control-directo/tolerancia-puntero";
import { accionDeTecla, type EventoTecla } from "@/lib/control-directo/atajos";

/** Pointer tolerance «Standard» de Freefall: 3 movimientos en 0,25 s. */
export const MOVIMIENTOS_PAUSA = 3;
export const VENTANA_MOVIMIENTO_MS = 250;

export interface CompaneroControlProps {
  /** Por defecto, el controlador único de la interfaz. */
  controlador?: ControladorControlUI;
  /** Pruebas: los eventos de Testing Library son sintéticos; aquí cuentan como de la persona. */
  confiarSinteticos?: boolean;
}

function sinServidor() {
  return () => {};
}

export function CompaneroControl({ controlador, confiarSinteticos = false }: CompaneroControlProps) {
  const c = controlador ?? controlDirectoUI();
  const s = useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
  const movimientos = useRef<{ t: number; x: number; y: number }[]>([]);
  const velocidad = useRef(leerAjustesControl().companero.velocidad);
  useEffect(() => {
    velocidad.current = leerAjustesControl().companero.velocidad;
  }, [s.abierta]);

  // Vigilancia de la persona: solo escucha (nunca `preventDefault`), fase de captura.
  useEffect(() => {
    if (typeof window === "undefined") return sinServidor();
    const real = (e: Event) => esEntradaReal(e, confiarSinteticos);
    const propia = (e: Event) => {
      const t = e.target;
      return typeof Element !== "undefined" && t instanceof Element && esSuperficiePropia(t);
    };
    const alTecla = (e: KeyboardEvent) => {
    if (!real(e)) return;
    if (e.key === "Escape") {
      c.registrarEsc();
      return;
    }

    const evento: EventoTecla = {
      key: e.key,
      code: e.code,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
      plataforma: typeof navigator !== "undefined" && navigator.platform ? (navigator.platform as any as "macos" | "windows" | "linux") : "macos",
    };

    const atajos = leerAjustesControl().atajos;
    const accion = accionDeTecla(evento, atajos);

    if (accion === "pararTodo" || accion === "paradaExtra") {
      c.detener();
      return;
    }

    if (!propia(e)) {
      if (accion === "hablar") {
        c.abrir("orbe");
      } else if (accion === "abrir") {
        c.abrir("programa");
      } else {
        c.registrarEntradaUsuario();
      }
    }
  };
    const alPuntero = (e: Event) => {
      if (!real(e) || propia(e)) return;
      c.registrarEntradaUsuario();
    };
  const tolerancia = leerAjustesControl().entrada.tolerancia;

  const alMover = (e: MouseEvent) => {
    if (!real(e) || propia(e) || !c.getSnapshot().corriendo) return;
    const t = typeof performance !== "undefined" ? performance.now() : Date.now();
    movimientos.current = [
      ...movimientos.current.filter((m) => t - m.t <= VENTANA_MOVIMIENTO_MS),
      { t, x: e.x, y: e.y },
    ];
    if (debePausar(movimientos.current, tolerancia)) {
      movimientos.current = [];
      c.registrarEntradaUsuario();
      setUltimaAccionAgente(t);
    }
  };
    window.addEventListener("keydown", alTecla, true);
    window.addEventListener("pointerdown", alPuntero, true);
    window.addEventListener("wheel", alPuntero, { capture: true, passive: true });
    window.addEventListener("mousemove", alMover, { capture: true, passive: true });
    return () => {
      window.removeEventListener("keydown", alTecla, true);
      window.removeEventListener("pointerdown", alPuntero, true);
      window.removeEventListener("wheel", alPuntero, true);
      window.removeEventListener("mousemove", alMover, true);
    };
  }, [c, confiarSinteticos]);

  const activo = s.corriendo || s.pendiente !== null;
  const verCompanero = s.mostrarCompanero && (s.abierta || activo) && s.objetivo !== null && s.estado !== "inactivo";
  return (
    <>
      {s.abierta && <CompaneroCaja estado={s} controlador={c} confiarSinteticos={confiarSinteticos} />}
      {verCompanero && (
        <Companero
          estado={s.estado}
          objetivo={s.objetivo}
          color={s.neurona.color}
          neurona={s.neurona.nombre}
          dicho={s.dicho}
          velocidad={velocidad.current}
          activo={activo}
          onParar={() => c.detener()}
        />
      )}
    </>
  );
}

export default CompaneroControl;
