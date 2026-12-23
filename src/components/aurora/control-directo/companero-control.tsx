"use client";

/**
 * Anfitrión del control directo en pantalla: la caja y el compañero, más la vigilancia de la persona
 * mientras Astraura actúa (Esc dos veces para; teclado o ratón de la persona pausan: «tu entrada gana»).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallClient/InputTap.swift` (solo escucha, nunca traga eventos),
 * `app/Sources/FreefallCore/Safety.swift` (`KillSwitch`: Esc Esc en 1 s, siempre activo;
 * `InputArbiter` y Pointer tolerance «Standard»: 3 movimientos en 0,25 s) e `InjectedInput.swift`
 * (los eventos sintéticos no cuentan como de la persona). Los atajos (hablar, abrir, parar) salen de
 * `Shortcuts.swift`; solo la tecla de un atajo que actúa se consume, el resto pasa sin tocar.
 *
 * Se monta una vez en el layout raíz. Lo abren el orbe y el dock (`abrirControlDirecto`).
 */

import { useEffect, useRef, useSyncExternalStore } from "react";
import { admiteEntrada, controlDirectoUI, type ControladorControlUI } from "@/lib/control-directo/control-ui";
import { accionDeTecla, conflictos } from "@/lib/control-directo/atajos";
import type { OidoLive } from "@/lib/control-directo/live";
import { CLAVE_AJUSTES_CONTROL, EVENTO_AJUSTES_CONTROL, leerAjustesControl } from "@/lib/control-directo/perfil";
import { esSuperficiePropia } from "@/lib/control-directo/tabla-elementos";
import { Companero } from "./companero";
import { CompaneroCaja, esEntradaReal } from "./companero-caja";
import { debePausar, setUltimaAccionAgente } from "@/lib/control-directo/tolerancia-puntero";

/** Pointer tolerance «Standard» de Freefall: 3 movimientos en 0,25 s. */
export const MOVIMIENTOS_PAUSA = 3;
export const VENTANA_MOVIMIENTO_MS = 250;

export interface CompaneroControlProps {
  /** Por defecto, el controlador único de la interfaz. */
  controlador?: ControladorControlUI;
  /** Pruebas: los eventos de Testing Library son sintéticos; aquí cuentan como de la persona. */
  confiarSinteticos?: boolean;
  /** Pruebas: el oído de «Hablar y mirar». */
  oidoLive?: OidoLive;
}

function sinServidor() {
  return () => {};
}

const CAMPOS_TEXTO =
  'input:not([type="button"],[type="submit"],[type="reset"],[type="checkbox"],[type="radio"],[type="range"],[type="color"],[type="file"],[type="image"]), textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

/** ¿Se está escribiendo? Mira el destino real, también dentro de un componente con sombra. */
function enCampoTexto(e: Event): boolean {
  const t = e.composedPath()[0] ?? e.target;
  return t instanceof Element && t.closest(CAMPOS_TEXTO) !== null;
}

/** Pulsa el micrófono de la caja en cuanto está listo; sin dictado en este navegador, queda la caja para escribir. */
function pulsarMicrofono(): ReturnType<typeof setInterval> {
  let intentos = 10;
  const reloj = setInterval(() => {
    const mic = document.querySelector<HTMLButtonElement>("[data-control-directo] form button[aria-pressed]");
    const listo = mic !== null && !mic.disabled;
    if (listo || --intentos <= 0) clearInterval(reloj);
    if (listo) mic.click();
  }, 30);
  return reloj;
}

export function CompaneroControl({ controlador, confiarSinteticos = false, oidoLive }: CompaneroControlProps) {
  const c = controlador ?? controlDirectoUI();
  const s = useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
  const movimientos = useRef<{ t: number; x: number; y: number }[]>([]);
  const velocidad = useRef(leerAjustesControl().companero.velocidad);
  useEffect(() => {
    velocidad.current = leerAjustesControl().companero.velocidad;
  }, [s.abierta]);

  // Los atajos se releen al cambiar los ajustes, no en cada tecla.
  const atajos = useRef(leerAjustesControl().atajos);
  const microfono = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(() => {
    const releer = (e: Event) => {
      if (e instanceof StorageEvent && e.key !== null && e.key !== CLAVE_AJUSTES_CONTROL) return;
      atajos.current = leerAjustesControl().atajos;
    };
    atajos.current = leerAjustesControl().atajos;
    window.addEventListener(EVENTO_AJUSTES_CONTROL, releer);
    window.addEventListener("storage", releer);
    return () => {
      window.removeEventListener(EVENTO_AJUSTES_CONTROL, releer);
      window.removeEventListener("storage", releer);
      clearInterval(microfono.current);
    };
  }, []);

  // Al abrir la caja, avisa del primer atajo que no puede funcionar.
  useEffect(() => {
    if (!s.abierta) return;
    const choque = conflictos(atajos.current).find((x) => x.bloquea);
    if (choque) c.establecerAvisos(choque.mensaje, c.getSnapshot().avisoActualizacion);
  }, [c, s.abierta]);

  // Vigilancia de la persona: solo escucha (salvo la tecla de un atajo que actúa), fase de captura.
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
      const accion = accionDeTecla(e, atajos.current);
      const parar = accion === "pararTodo" || accion === "paradaExtra";
      // Parar vale siempre; hablar y abrir, solo si no se está escribiendo.
      if (accion && (parar || !enCampoTexto(e))) {
        e.preventDefault();
        if (e.repeat) return;
        if (parar) return c.detener();
        c.abrir("programa");
        if (accion === "hablar") {
          clearInterval(microfono.current);
          microfono.current = pulsarMicrofono();
        }
        return;
      }
      if (propia(e)) return; // escribir en la caja no es «tomar el control»
      c.registrarEntradaUsuario();
    };
    const alPuntero = (e: Event) => {
      if (!real(e) || propia(e)) return;
      c.registrarEntradaUsuario();
    };
  const tolerancia = leerAjustesControl().entrada.tolerancia;

  const alMover = (e: MouseEvent) => {
    if (!real(e) || propia(e) || !admiteEntrada(c.getSnapshot())) return;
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
      {s.abierta && <CompaneroCaja estado={s} controlador={c} confiarSinteticos={confiarSinteticos} oidoLive={oidoLive} />}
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
