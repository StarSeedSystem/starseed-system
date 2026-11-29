"use client";

/**
 * Menú ÚNICO de selección de texto del sistema (SEL1128).
 *
 * Sustituye a los tres menús que había (global-selection-menu, text-selection-toolbar y el de
 * system-selection-provider), que se pisaban y no ofrecían copiar/cortar/pegar/guardar. Sale al
 * seleccionar con ratón, teclado (Mayús + flechas) o toque. NO roba el foco ni colapsa la
 * selección (preventDefault en el mousedown/pointerdown de sus botones), se coloca sin tapar el
 * texto (debajo en táctil, para no pelear con la barra nativa), cierra con Escape, clic fuera o
 * scroll y se maneja con teclado (Alt + Intro enfoca la barra; flechas; Escape devuelve el foco).
 * Las mismas acciones se registran en el menú del clic derecho (`MenuTexto`), que es el camino
 * con teclado Mayús + F10.
 *
 * La lógica pura (qué acciones salen) vive en `lib/seleccion/acciones-seleccion.ts`.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  BookmarkPlus,
  Copy,
  Ellipsis,
  Languages,
  MessageSquareQuote,
  ClipboardPaste,
  Scissors,
  Search,
  Share2,
  TextSelect,
  Volume2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAurora } from "@/components/aurora/aurora-provider";
import { saveResource } from "@/lib/library-store";
import {
  entradasRegistradas,
  entradasVisibles,
  paginaEstaTraducida,
  registrarEntradaMenuTexto,
  type ContextoMenuTexto,
} from "@/components/traduccion/menu-texto";
import { capturarSeleccionEditable, type ObjetivoEditable } from "@/components/traduccion/reemplazar-seleccion";
import {
  accionesDisponibles,
  citarParaAstraura,
  posicionarMenu,
  rutaInvestigar,
  tituloBiblioteca,
  type AccionSeleccion,
  type ContextoAcciones,
  type IdAccionSeleccion,
  type PosicionMenu,
} from "@/lib/seleccion/acciones-seleccion";
import {
  copiarTexto,
  cortarSeleccion,
  leerSeleccionViva,
  pegarDesdePortapapeles,
  seleccionarTodoEn,
  type SeleccionViva,
} from "@/lib/seleccion/dom-seleccion";
import { conversarConAstraura } from "@/lib/seleccion/puente-astraura";
import { MarcaSeleccionVisible } from "@/components/seleccion/marca-seleccion-visible";
import { limpiarGestosSeleccion } from "@/lib/seleccion/gestos-seleccion";

/** Entradas del registro del clic derecho que también aparecen en «Más». */
const IDS_TRADUCCION = ["traducir-seleccion", "reemplazar-por-traduccion"];

const ICONOS: Record<IdAccionSeleccion, React.ReactNode> = {
  copiar: <Copy className="h-4 w-4" aria-hidden />,
  cortar: <Scissors className="h-4 w-4" aria-hidden />,
  pegar: <ClipboardPaste className="h-4 w-4" aria-hidden />,
  biblioteca: <BookmarkPlus className="h-4 w-4" aria-hidden />,
  compartir: <Share2 className="h-4 w-4" aria-hidden />,
  conversar: <MessageSquareQuote className="h-4 w-4" aria-hidden />,
  investigar: <Search className="h-4 w-4" aria-hidden />,
  leer: <Volume2 className="h-4 w-4" aria-hidden />,
  "seleccionar-todo": <TextSelect className="h-4 w-4" aria-hidden />,
};

/** Lo que hace falta para ejecutar una acción, venga de la barra o del clic derecho. */
interface Instantanea {
  readonly texto: string;
  readonly editable: boolean;
  readonly soloLectura: boolean;
  readonly anfitrion: HTMLElement | null;
  readonly rango: Range | null;
  readonly editableCapturada: ObjetivoEditable | null;
}

function puedeCompartirAhora(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

const botonClase =
  "inline-flex h-10 min-w-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-white/90 " +
  "transition-colors duration-150 hover:bg-white/15 focus-visible:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70";

export function MenuSeleccionSistema() {
  const router = useRouter();
  const aurora = useAurora();
  const [sel, setSel] = useState<Instantanea | null>(null);
  const [caja, setCaja] = useState<SeleccionViva["caja"] | null>(null);
  const [pos, setPos] = useState<PosicionMenu | null>(null);
  const [masAbierto, setMasAbierto] = useState(false);
  const refMenu = useRef<HTMLDivElement>(null);
  const refFoco = useRef<HTMLElement | null>(null);
  const refApuntado = useRef(false);
  const refTemporizador = useRef<number | null>(null);
  /** Hasta cuándo no reabrir: el clic derecho abre su propio menú y el soltar no debe duplicarlo. */
  const refSilencio = useRef(0);
  const refAurora = useRef(aurora);
  refAurora.current = aurora;
  const refRouter = useRef(router);
  refRouter.current = router;

  const cerrar = useCallback(() => {
    setSel(null);
    setCaja(null);
    setPos(null);
    setMasAbierto(false);
  }, []);

  /** Recoge la selección viva y abre/actualiza/cierra el menú. */
  const refrescar = useCallback(() => {
    const viva = leerSeleccionViva(document);
    if (!viva || viva.esClave) {
      cerrar();
      return;
    }
    const seleccion = document.getSelection();
    const rango = viva.anfitrion && "select" in viva.anfitrion ? null : seleccion?.rangeCount ? seleccion.getRangeAt(0).cloneRange() : null;
    setSel({
      texto: viva.texto,
      editable: viva.editable,
      soloLectura: viva.soloLectura,
      anfitrion: viva.anfitrion,
      rango,
      editableCapturada: capturarSeleccionEditable(document),
    });
    setCaja(viva.caja);
  }, [cerrar]);

  const programar = useCallback(
    (ms: number) => {
      if (refTemporizador.current !== null) window.clearTimeout(refTemporizador.current);
      refTemporizador.current = window.setTimeout(() => {
        refTemporizador.current = null;
        if (refApuntado.current) return; // se espera al soltar
        if (Date.now() < refSilencio.current) return;
        refrescar();
      }, ms);
    },
    [refrescar],
  );

  // ── Escucha de la selección ────────────────────────────────────────────────
  useEffect(() => {
    const tactil = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const dentro = (e: Event) => !!refMenu.current && e.target instanceof Node && refMenu.current.contains(e.target);

    const alCambiar = () => programar(tactil() ? 380 : 140);
    const alBajar = (e: PointerEvent) => {
      if (dentro(e) || e.button > 0) return; // el botón derecho lo atiende el menú contextual
      refApuntado.current = true;
      cerrar();
    };
    const alSoltar = (e: Event) => {
      if ((e as PointerEvent).button > 0) return;
      refApuntado.current = false;
      // Red de seguridad: un arrastre de ventana que no llegó a soltar no deja el documento
      // sin selección (html.ss-gesto aplica user-select: none a todo).
      limpiarGestosSeleccion();
      if (!dentro(e)) programar(40);
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (refMenu.current) {
          cerrar();
          refFoco.current?.focus?.({ preventScroll: true });
        }
        return;
      }
      if (e.altKey && e.key === "Enter" && refMenu.current) {
        e.preventDefault();
        refFoco.current = document.activeElement as HTMLElement | null;
        refMenu.current.querySelector<HTMLButtonElement>("button")?.focus();
        return;
      }
      if (dentro(e)) return;
      if (e.key.startsWith("Arrow") || e.key === "a" || e.key === "A" || e.key === "Shift" || e.key === "Home" || e.key === "End") {
        programar(160);
      }
    };
    const alScroll = (e: Event) => {
      if (!dentro(e)) cerrar();
    };
    const alMenuContextual = () => {
      refSilencio.current = Date.now() + 600;
      cerrar();
    };
    const alPerderFoco = () => {
      refApuntado.current = false; // un pointerup fuera de la ventana no llega: no se queda esperando
      cerrar();
    };

    document.addEventListener("selectionchange", alCambiar);
    document.addEventListener("pointerdown", alBajar, true);
    document.addEventListener("pointerup", alSoltar, true);
    document.addEventListener("pointercancel", alSoltar, true);
    document.addEventListener("keyup", alTeclear);
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("scroll", alScroll, true);
    document.addEventListener("contextmenu", alMenuContextual, true);
    window.addEventListener("resize", cerrar);
    window.addEventListener("blur", alPerderFoco);
    return () => {
      document.removeEventListener("selectionchange", alCambiar);
      document.removeEventListener("pointerdown", alBajar, true);
      document.removeEventListener("pointerup", alSoltar, true);
      document.removeEventListener("pointercancel", alSoltar, true);
      document.removeEventListener("keyup", alTeclear);
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("scroll", alScroll, true);
      document.removeEventListener("contextmenu", alMenuContextual, true);
      window.removeEventListener("resize", cerrar);
      window.removeEventListener("blur", alPerderFoco);
      if (refTemporizador.current !== null) window.clearTimeout(refTemporizador.current);
    };
  }, [cerrar, programar]);

  // ── Ejecución (compartida con el clic derecho) ─────────────────────────────
  const ejecutar = useCallback(async (id: IdAccionSeleccion, s: Instantanea) => {
    const restaurar = () => {
      // Si el foco se movió (teclado o clic derecho), vuelve al campo y recupera la selección.
      const a = s.anfitrion;
      if (a && document.activeElement !== a) {
        a.focus({ preventScroll: true });
        if (s.rango && !("select" in a)) {
          const sl = document.getSelection();
          sl?.removeAllRanges();
          sl?.addRange(s.rango);
        }
      }
    };
    const viva: SeleccionViva = {
      texto: s.texto,
      caja: { top: 0, bottom: 0, left: 0, right: 0 },
      editable: s.editable,
      soloLectura: s.soloLectura,
      esClave: false,
      anfitrion: s.anfitrion,
    };
    switch (id) {
      case "copiar": {
        restaurar();
        const ok = await copiarTexto(s.texto);
        if (ok) toast.success("Texto copiado");
        else toast.error("El navegador no dejó copiar. Usa Ctrl/Cmd + C.");
        break;
      }
      case "cortar": {
        restaurar();
        const ok = await cortarSeleccion(viva);
        if (ok) toast.success("Texto cortado");
        else toast.error("No se pudo cortar. Usa Ctrl/Cmd + X.");
        break;
      }
      case "pegar": {
        restaurar();
        const ok = await pegarDesdePortapapeles();
        if (!ok) toast.message("El navegador no deja leer el portapapeles. Pega con Ctrl/Cmd + V.");
        break;
      }
      case "seleccionar-todo":
        seleccionarTodoEn(document, s.anfitrion);
        return; // la selección nueva reabre el menú
      case "biblioteca": {
        saveResource({
          kind: "texto",
          title: tituloBiblioteca(s.texto),
          origin: typeof location !== "undefined" ? location.pathname : undefined,
          content: s.texto.slice(0, 5000),
        });
        toast.success("Guardado en tu Biblioteca", { description: "Lo encuentras en Biblioteca > Mi colección." });
        break;
      }
      case "compartir": {
        try {
          await navigator.share({ title: "StarSeed", text: s.texto.slice(0, 5000) });
        } catch (e) {
          if (!(e instanceof DOMException && e.name === "AbortError")) toast.error("No se pudo compartir.");
        }
        break;
      }
      case "conversar":
        conversarConAstraura(citarParaAstraura(s.texto));
        break;
      case "investigar":
        refRouter.current.push(rutaInvestigar(s.texto));
        break;
      case "leer": {
        const motor = refAurora.current;
        if (motor?.speak) motor.speak(s.texto, motor.activePersonality);
        break;
      }
    }
  }, []);

  const alPulsar = useCallback(
    (id: IdAccionSeleccion) => {
      if (!sel) return;
      const s = sel;
      cerrar();
      void ejecutar(id, s);
    },
    [sel, cerrar, ejecutar],
  );

  // ── Clic derecho: las mismas acciones en el menú que ya existía ────────────
  useEffect(() => {
    const ids: IdAccionSeleccion[] = ["copiar", "cortar", "pegar", "biblioteca", "compartir", "conversar", "investigar", "leer"];
    const etiquetas: Record<string, string> = {
      copiar: "Copiar",
      cortar: "Cortar",
      pegar: "Pegar",
      biblioteca: "Guardar en Biblioteca",
      compartir: "Compartir",
      conversar: "Conversar con Astraura",
      investigar: "Investigar en el navegador",
      leer: "Leer en voz alta",
    };
    const ctxDe = (c: ContextoMenuTexto): ContextoAcciones => ({
      texto: c.seleccion,
      editable: c.editable,
      puedeCompartir: puedeCompartirAhora(),
      puedeLeer: typeof refAurora.current?.speak === "function",
    });
    const instantaneaDe = (c: ContextoMenuTexto): Instantanea => {
      const anfitrion = (c.seleccionEditable?.elemento ?? (c.editable ? (c.objetivo as HTMLElement | null) : null)) ?? null;
      return {
        texto: c.seleccion,
        editable: c.editable,
        soloLectura: false,
        anfitrion,
        rango: null,
        editableCapturada: c.seleccionEditable ?? null,
      };
    };
    const quitar = ids.map((id) =>
      registrarEntradaMenuTexto({
        id: `sel-${id}`,
        etiqueta: etiquetas[id],
        visible: (c) => accionesDisponibles(ctxDe(c)).some((a) => a.id === id),
        ejecutar: (c) => void ejecutar(id, instantaneaDe(c)),
      }),
    );
    return () => quitar.forEach((q) => q());
  }, [ejecutar]);

  // ── Colocación ─────────────────────────────────────────────────────────────
  const acciones: AccionSeleccion[] = sel
    ? accionesDisponibles({
        texto: sel.texto,
        editable: sel.editable,
        soloLectura: sel.soloLectura,
        puedeCompartir: puedeCompartirAhora(),
        puedeLeer: typeof aurora?.speak === "function",
      })
    : [];
  const principales = acciones.filter((a) => a.grupo === "principal");
  const masAcciones = acciones.filter((a) => a.grupo === "mas");
  const traducciones = sel
    ? entradasVisibles(
        entradasRegistradas().filter((e) => IDS_TRADUCCION.includes(e.id)),
        contextoDeTraduccion(sel),
      )
    : [];
  const hayMas = masAcciones.length + traducciones.length > 0;

  useLayoutEffect(() => {
    if (!caja || !refMenu.current) return;
    const r = refMenu.current.getBoundingClientRect();
    const tactil = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    setPos(
      posicionarMenu(
        caja,
        { ancho: r.width, alto: r.height },
        { ancho: window.innerWidth, alto: window.innerHeight },
        tactil,
      ),
    );
  }, [caja, masAbierto, sel?.texto]);

  const alAlPuntero = (e: React.SyntheticEvent) => {
    // Mantiene el foco y la selección donde estaban.
    e.preventDefault();
  };

  const alTeclado = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const raiz = (e.target as HTMLElement).closest('[role="menu"]');
    const botones = Array.from(raiz?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') ?? []);
    const i = botones.indexOf(document.activeElement as HTMLButtonElement);
    const avanza = e.key === "ArrowRight" || e.key === "ArrowDown";
    botones[(i + (avanza ? 1 : botones.length - 1)) % botones.length]?.focus();
  };

  return (
    <>
      <MarcaSeleccionVisible />
      {sel && (
        <div
          ref={refMenu}
          data-menu-seleccion=""
          role="menu"
          aria-label="Acciones del texto seleccionado"
          aria-orientation="horizontal"
          aria-keyshortcuts="Alt+Enter"
          onMouseDown={alAlPuntero}
          onPointerDown={alAlPuntero}
          onKeyDown={alTeclado}
          style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
          className="fixed z-[1250] flex max-w-[calc(100vw-16px)] flex-col gap-1 rounded-2xl border border-white/15 bg-[#0A0F1D]/95 p-1 text-white shadow-lg shadow-black/50 backdrop-blur-[16px] [box-shadow:inset_0_1px_0_rgba(255,255,255,0.15)]"
        >
          <div className="flex flex-wrap items-center gap-0.5">
            {principales.map((a) => (
              <button
                key={a.id}
                type="button"
                role="menuitem"
                title={a.etiqueta}
                aria-label={a.etiqueta}
                onClick={() => alPulsar(a.id)}
                className={botonClase}
              >
                {ICONOS[a.id]}
                <span className="hidden lg:inline">{a.etiqueta}</span>
              </button>
            ))}
            {hayMas && (
              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={masAbierto}
                title="Más"
                aria-label="Más acciones"
                onClick={() => setMasAbierto((v) => !v)}
                className={cn(botonClase, masAbierto && "bg-white/15")}
              >
                <Ellipsis className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
          {masAbierto && hayMas && (
            <div role="menu" aria-label="Más acciones del texto" className="flex w-56 flex-col border-t border-white/10 pt-1">
              {masAcciones.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="menuitem"
                  onClick={() => alPulsar(a.id)}
                  className={cn(botonClase, "w-full justify-start")}
                >
                  {ICONOS[a.id]}
                  {a.etiqueta}
                </button>
              ))}
              {traducciones.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const contexto = contextoDeTraduccion(sel);
                    cerrar();
                    e.ejecutar(contexto);
                  }}
                  className={cn(botonClase, "w-full justify-start")}
                >
                  <Languages className="h-4 w-4" aria-hidden />
                  {e.etiqueta}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** El contexto que esperan las entradas de traducción del registro del clic derecho. */
function contextoDeTraduccion(s: Instantanea): ContextoMenuTexto {
  const objetivo =
    s.anfitrion ??
    (s.rango?.commonAncestorContainer
      ? s.rango.commonAncestorContainer.nodeType === 3
        ? s.rango.commonAncestorContainer.parentElement
        : (s.rango.commonAncestorContainer as Element)
      : null);
  return {
    seleccion: s.texto,
    objetivo,
    paginaTraducida: paginaEstaTraducida(),
    seleccionEditable: s.editableCapturada,
    editable: s.editable,
  };
}
