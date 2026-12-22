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
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  BookmarkPlus,
  Copy,
  Ellipsis,
  Highlighter,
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
  colorResaltadoSiguiente,
  debeElegirPersonalidad,
  opcionesLectura,
  posicionarMenu,
  rutaInvestigar,
  tituloBiblioteca,
  type AccionSeleccion,
  type ContextoAcciones,
  type IdAccionSeleccion,
  type PosicionMenu,
  viasCompartir,
} from "@/lib/seleccion/acciones-seleccion";
import {
  copiarTexto,
  cortarSeleccion,
  leerSeleccionViva,
  pegarDesdePortapapeles,
  seleccionarTodoEn,
  type SeleccionViva,
} from "@/lib/seleccion/dom-seleccion";
import { borrarResaltados, pintarResaltados } from "@/lib/seleccion/pintar-resaltados";
import { conversarConAstraura } from "@/lib/seleccion/puente-astraura";
import { agregarResaltado, leerResaltados } from "@/lib/seleccion/resaltados";
import { MarcaSeleccionVisible } from "@/components/seleccion/marca-seleccion-visible";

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
  resaltar: <Highlighter className="h-4 w-4" aria-hidden />,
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

/** «Compartir» siempre sale: sin `navigator.share` (WKWebView, Linux, Firefox) abre la hoja propia. */
function puedeCompartirAhora(): boolean {
  return true;
}

function hayCompartirNativo(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

interface PersonaLeer {
  readonly id?: string;
  readonly name: string;
}

/** Hoja que se abre sobre el menú: vías de Compartir o personalidades para Leer. */
type HojaAbierta = { tipo: "compartir"; texto: string } | { tipo: "leer"; texto: string; personas: readonly PersonaLeer[] };

const TIPOS_CAMPO = ["text", "search", "url", "tel", "email"];

/**
 * Campo editable con el cursor y SIN texto seleccionado bajo el puntero: ahí solo cabe «Pegar».
 * Las contraseñas y los campos de solo lectura se quedan fuera.
 */
function campoEditableVacio(objetivo: EventTarget | null): HTMLElement | null {
  if (!(objetivo instanceof Element)) return null;
  const campo = objetivo.closest<HTMLElement>('input, textarea, [contenteditable]:not([contenteditable="false"])');
  if (!campo) return null;
  if (campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement) {
    if (campo instanceof HTMLInputElement && !TIPOS_CAMPO.includes(campo.type)) return null;
    if (campo.readOnly || campo.disabled) return null;
    return campo.selectionStart === campo.selectionEnd ? campo : null;
  }
  if (!campo.isContentEditable) return null;
  const sel = document.getSelection();
  return !sel || sel.isCollapsed ? campo : null;
}

const CONTEXTO_RESALTADO = 40;

/**
 * Texto que se resalta y hasta 40 caracteres a cada lado. El contexto sale del MISMO nodo de texto
 * porque `pintarResaltados` lo compara dentro de un nodo; los espacios de los bordes de la
 * selección pasan al contexto porque el texto se guarda recortado.
 */
function fragmentoResaltado(texto: string, rango: Range | null): { texto: string; antes: string; despues: string } {
  const crudo = rango?.toString() ?? "";
  if (!rango || !crudo.trim()) return { texto: texto.trim(), antes: "", despues: "" };
  const { startContainer: inicio, endContainer: fin } = rango;
  const previo = inicio.nodeType === Node.TEXT_NODE ? (inicio.textContent ?? "").slice(0, rango.startOffset) : "";
  const posterior = fin.nodeType === Node.TEXT_NODE ? (fin.textContent ?? "").slice(rango.endOffset) : "";
  const margenInicio = crudo.slice(0, crudo.length - crudo.trimStart().length);
  const margenFin = crudo.slice(crudo.trimEnd().length);
  return {
    texto: crudo.trim(),
    antes: (previo + margenInicio).slice(-CONTEXTO_RESALTADO),
    despues: (margenFin + posterior).slice(0, CONTEXTO_RESALTADO),
  };
}

/** Repinta los resaltados de la ruta actual; borra antes para no acumular ni dejar los de otra ruta. */
function repintarResaltados(): void {
  try {
    borrarResaltados(document);
    pintarResaltados(document, leerResaltados(window.localStorage, window.location.pathname));
  } catch {
    /* almacén bloqueado por el navegador: no hay nada que pintar */
  }
}

/** Guarda el resaltado en la ruta actual y dice qué pasó de verdad (el almacén puede estar lleno). */
function guardarResaltado(s: Instantanea): "guardado" | "repetido" | "fallo" {
  try {
    const almacen = window.localStorage;
    const ruta = window.location.pathname;
    const previos = leerResaltados(almacen, ruta);
    const color = colorResaltadoSiguiente(previos.map((r) => r.color));
    const ahora = Date.now();
    const datos = { ...fragmentoResaltado(s.texto, s.rango), color, editable: s.editable };
    if (!agregarResaltado(almacen, ruta, datos, ahora)) return "repetido";
    // `agregarResaltado` calla si el almacén no deja escribir: se comprueba releyendo.
    return leerResaltados(almacen, ruta).some((r) => r.t === ahora) ? "guardado" : "fallo";
  } catch {
    return "fallo";
  }
}

/** Dentro de un campo (también de solo lectura) no se puede pintar: ahí no se ofrece «Resaltar». */
function esCampo(el: HTMLElement | null): boolean {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
}

const botonClase =
  "inline-flex h-10 min-w-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-white/90 " +
  "transition-colors duration-150 hover:bg-white/15 focus-visible:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70";

export function MenuSeleccionSistema() {
  const router = useRouter();
  const rutaActual = usePathname();
  const aurora = useAurora();
  const [sel, setSel] = useState<Instantanea | null>(null);
  const [caja, setCaja] = useState<SeleccionViva["caja"] | null>(null);
  const [pos, setPos] = useState<PosicionMenu | null>(null);
  const [masAbierto, setMasAbierto] = useState(false);
  const [hoja, setHoja] = useState<HojaAbierta | null>(null);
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
      document.documentElement.classList.remove("ss-gesto");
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
    /** Cursor en un campo sin selección: el menú ofrece solo «Pegar». */
    const abrirPegar = (campo: HTMLElement) => {
      refSilencio.current = Date.now() + 600;
      const r = campo.getBoundingClientRect();
      setSel({ texto: "", editable: true, soloLectura: false, anfitrion: campo, rango: null, editableCapturada: null });
      setCaja({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
      setMasAbierto(false);
    };
    const alMenuContextual = (e: Event) => {
      const campo = campoEditableVacio(e.target);
      if (campo && !dentro(e)) {
        e.preventDefault();
        abrirPegar(campo);
        return;
      }
      refSilencio.current = Date.now() + 600;
      cerrar();
    };
    // Pulsación larga táctil (WKWebView/iOS no lanza `contextmenu`).
    let pulsacion: number | null = null;
    let origen = { x: 0, y: 0 };
    const soltarPulsacion = () => {
      if (pulsacion !== null) window.clearTimeout(pulsacion);
      pulsacion = null;
    };
    const alBajarTactil = (e: PointerEvent) => {
      if (e.pointerType !== "touch" || dentro(e)) return;
      const campo = campoEditableVacio(e.target);
      if (!campo) return;
      origen = { x: e.clientX, y: e.clientY };
      soltarPulsacion();
      pulsacion = window.setTimeout(() => {
        pulsacion = null;
        const aun = campoEditableVacio(campo);
        if (aun) abrirPegar(aun);
      }, 550);
    };
    const alMoverTactil = (e: PointerEvent) => {
      if (pulsacion !== null && Math.hypot(e.clientX - origen.x, e.clientY - origen.y) > 10) soltarPulsacion();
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
    document.addEventListener("pointerdown", alBajarTactil, true);
    document.addEventListener("pointermove", alMoverTactil, true);
    document.addEventListener("pointerup", soltarPulsacion, true);
    document.addEventListener("pointercancel", soltarPulsacion, true);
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
      document.removeEventListener("pointerdown", alBajarTactil, true);
      document.removeEventListener("pointermove", alMoverTactil, true);
      document.removeEventListener("pointerup", soltarPulsacion, true);
      document.removeEventListener("pointercancel", soltarPulsacion, true);
      soltarPulsacion();
      window.removeEventListener("resize", cerrar);
      window.removeEventListener("blur", alPerderFoco);
      if (refTemporizador.current !== null) window.clearTimeout(refTemporizador.current);
    };
  }, [cerrar, programar]);

  // ── Resaltados guardados: al montar y en cada cambio de ruta ───────────────
  useEffect(() => {
    repintarResaltados();
  }, [rutaActual]);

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
        if (!hayCompartirNativo()) {
          setHoja({ tipo: "compartir", texto: s.texto });
          break;
        }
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
      case "resaltar": {
        const resultado = guardarResaltado(s);
        if (resultado === "guardado") {
          repintarResaltados();
          toast.success("Resaltado guardado");
        } else if (resultado === "repetido") toast.message("Ese texto ya estaba resaltado");
        else toast.error("No se pudo guardar el resaltado en este navegador.");
        break;
      }
      case "leer": {
        const motor = refAurora.current;
        if (!motor?.speak) break;
        const crudas: readonly PersonaLeer[] = motor.personalities ?? [];
        const opciones = opcionesLectura(
          crudas.map((p) => ({ id: p.id ?? p.name, nombre: p.name })),
          motor.activePersonality,
        );
        const personas = opciones
          .map((o) => crudas.find((p) => (p.id ?? p.name) === o.id))
          .filter((p): p is PersonaLeer => !!p);
        // Con varias personalidades se deja elegir (como el menú anterior); con una, lee directo.
        if (debeElegirPersonalidad(opciones)) setHoja({ tipo: "leer", texto: s.texto, personas });
        else motor.speak(s.texto, motor.activePersonality);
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
      }).filter((a) => a.id !== "resaltar" || !esCampo(sel.anfitrion))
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
      {hoja && (
        <HojaSeleccion
          hoja={hoja}
          alCerrar={() => setHoja(null)}
          alLeer={(persona) => refAurora.current?.speak?.(hoja.texto, persona)}
          alPublicar={() => refRouter.current.push(`/publicar?intent=${encodeURIComponent(hoja.texto.replace(/\s+/g, " ").trim().slice(0, 200))}`)}
        />
      )}
    </>
  );
}

const ICONOS_VIA: Record<string, React.ReactNode> = {
  copiar: <Copy className="h-4 w-4" aria-hidden />,
  mensajes: <MessageSquareQuote className="h-4 w-4" aria-hidden />,
  publicacion: <Share2 className="h-4 w-4" aria-hidden />,
  biblioteca: <BookmarkPlus className="h-4 w-4" aria-hidden />,
};
const hojaBoton = cn(botonClase, "w-full justify-start");

/** Hoja propia: las vías reales de Compartir (sin `navigator.share`) o la elección de personalidad al Leer. */
function HojaSeleccion({
  hoja,
  alCerrar,
  alLeer,
  alPublicar,
}: {
  hoja: HojaAbierta;
  alCerrar: () => void;
  alLeer: (persona: PersonaLeer) => void;
  alPublicar: () => void;
}) {
  const [chats, setChats] = useState<{ id: string; titulo: string }[] | null>(null);
  const [verChats, setVerChats] = useState(false);

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && alCerrar();
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [alCerrar]);

  const abrirChats = async () => {
    setVerChats(true);
    try {
      const { listThreads } = await import("@/lib/messages/dm");
      const hilos = await listThreads();
      setChats(hilos.map((h) => ({ id: h.id, titulo: h.title?.trim() || "Chat sin título" })));
    } catch {
      setChats([]);
    }
  };
  const enviar = async (id: string) => {
    alCerrar();
    const { sendMessage } = await import("@/lib/messages/dm");
    const ok = await sendMessage(id, { body: hoja.texto.slice(0, 5000) }).catch(() => null);
    if (ok) toast.success("Enviado al chat");
    else toast.error("No se pudo enviar. ¿Has iniciado sesión?");
  };
  const copiar = async () => {
    alCerrar();
    if (await copiarTexto(hoja.texto)) toast.success("Texto copiado");
    else toast.error("El navegador no dejó copiar. Usa Ctrl/Cmd + C.");
  };
  const guardar = () => {
    alCerrar();
    saveResource({ kind: "texto", title: tituloBiblioteca(hoja.texto), origin: location.pathname, content: hoja.texto.slice(0, 5000) });
    toast.success("Guardado en tu Biblioteca", { description: "Lo encuentras en Biblioteca > Mi colección." });
  };

  const titulo = hoja.tipo === "leer" ? "Leer con…" : verChats ? "Enviar a un chat" : "Compartir";
  return (
    <div
      data-menu-seleccion=""
      role="dialog"
      aria-label={titulo}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed inset-x-2 bottom-4 z-[1260] mx-auto flex max-h-[70vh] w-[min(22rem,calc(100vw-16px))] flex-col gap-1 overflow-y-auto rounded-2xl border border-white/15 bg-[#0A0F1D]/95 p-2 text-white shadow-lg shadow-black/50 backdrop-blur-[16px]"
    >
      <div className="flex items-center justify-between px-2 pb-1 text-xs font-semibold text-white/70">
        {titulo}
        <button type="button" aria-label="Cerrar" onClick={alCerrar} className={cn(botonClase, "h-8 min-w-8")}>
          ×
        </button>
      </div>
      {hoja.tipo === "leer" &&
        hoja.personas.map((p) => (
          <button key={p.id ?? p.name} type="button" className={hojaBoton} onClick={() => { alCerrar(); alLeer(p); }}>
            <Volume2 className="h-4 w-4" aria-hidden />
            {p.name}
          </button>
        ))}
      {hoja.tipo === "compartir" && !verChats &&
        viasCompartir({ texto: hoja.texto, puedeCompartir: false }).map((v) => (
          <button
            key={v.id}
            type="button"
            className={hojaBoton}
            onClick={() => {
              if (v.id === "copiar") void copiar();
              else if (v.id === "mensajes") void abrirChats();
              else if (v.id === "publicacion") { alCerrar(); alPublicar(); }
              else if (v.id === "biblioteca") guardar();
            }}
          >
            {ICONOS_VIA[v.id]}
            {v.etiqueta}
          </button>
        ))}
      {hoja.tipo === "compartir" && verChats && (
        <>
          {chats === null && <p className="px-2 py-1 text-xs text-white/60">Buscando tus chats…</p>}
          {chats?.length === 0 && <p className="px-2 py-1 text-xs text-white/60">No hay chats. Inicia sesión o abre uno en Mensajes.</p>}
          {chats?.map((c) => (
            <button key={c.id} type="button" className={hojaBoton} onClick={() => void enviar(c.id)}>
              <MessageSquareQuote className="h-4 w-4" aria-hidden />
              <span className="truncate">{c.titulo}</span>
            </button>
          ))}
        </>
      )}
    </div>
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
