// @vitest-environment jsdom
/**
 * FFS1221-06 · Ejecutor dentro del OS, tabla de elementos, mapeo y plan de eventos.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): vectores traducidos de
 * `MappingAndPlanTests.swift`, `ElementTableTests.swift`, `SeenCommandsTests.swift`, `test_act.py`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parsearLinea, type Orden, type TablaElementos } from "../gramatica";
import {
  ALMACEN_DOM,
  COMANDO_ENTRADA_PROPIA,
  EjecutorControl,
  ejecutarOrden,
  ejecutorDeSesion,
  ordenesRemotas,
  publicarTablaDom,
  tipoDeAbrir,
  viaFreefall,
  type ContextoEjecucion,
  type PuertosEjecucion,
  type ResultadoEjecucion,
} from "../ejecutor";
import {
  EstadoSostenido,
  Mapeo,
  OrdenesVistas,
  SinMapeo,
  describirEvento,
  planificarEventos,
  rechazoPorLargo,
  tamanoCuadro,
  trocearUtf16,
} from "../mapeo";
import {
  AlmacenTablas,
  cambioElemento,
  lineasTabla,
  mismaTabla,
  numerarElementos,
  textoDialogo,
  type EntradaElemento,
  type FotoElemento,
} from "../tabla-elementos";
import { SesionControl, crearPlanificadorFalso } from "../sesion";
import { pasarCompuerta } from "../compuerta";
import type { RespuestaOrden } from "@/lib/control-remoto/orden";

// ── Ayudas ────────────────────────────────────────────────────────────────────

const rectOriginal = HTMLElement.prototype.getBoundingClientRect;

/** jsdom no maqueta: cada elemento dice su rectángulo con `data-r="x,y,w,h"`. */
function instalarRects(): void {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const d = (this.getAttribute("data-r") || "0,0,0,0").split(",").map(Number);
    const [x, y, w, h] = d;
    return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) } as DOMRect;
  };
}

/** Como `elementFromPoint`: el elemento más pequeño con rectángulo que contiene el punto. */
function elementoEn(x: number, y: number): Element | null {
  let mejor: Element | null = null;
  let area = Infinity;
  for (const el of Array.from(document.querySelectorAll("[data-r]"))) {
    const [ex, ey, w, h] = (el.getAttribute("data-r") as string).split(",").map(Number);
    if (x >= ex && x < ex + w && y >= ey && y < ey + h && w * h < area) {
      mejor = el;
      area = w * h;
    }
  }
  return mejor;
}

function linea(texto: string, elementos: TablaElementos | null = null, cuadro?: { ancho: number; alto: number }): Orden {
  const p = parsearLinea(texto, { elementos, ancho: cuadro?.ancho, alto: cuadro?.alto });
  if (!p || p.tipo !== "orden") throw new Error(`no es una orden: ${texto} → ${JSON.stringify(p)}`);
  return p;
}

function mausbotOk() {
  return { puedeActuar: vi.fn(async () => ({ ok: true, requiereConfirmacion: false })), anunciarAccion: vi.fn() };
}

const ctxOS: ContextoEjecucion = { destino: "os", modo: "conducir", nivelDestino: "controlar", dispositivoId: "d1" };

const CODIGOS = new Set([
  "stale_target", "no_frame_mapping", "no_target_app", "off_target_window", "off_target_element", "element_disabled",
  "background_focus", "bad_command", "draw_limit", "draw_secure_field", "draw_paused", "target_changed", "ax_focus_failed",
  "guide_mode", "off_target_app", "open_not_found", "open_scheme_refused", "open_invalid_url",
  "native_gate_missing", "no_remote_mapping", "remote_failed", "secure_field", "level_denied", "needs_confirmation",
  "stopped", "input_nack", "ink_unavailable", "type_refused", "open_refused", "no_port",
]);

function comprobarForma(r: ResultadoEjecucion): void {
  expect(typeof r.via).toBe("string");
  expect(r.via.length).toBeGreaterThan(0);
  if (!r.ok) {
    expect(r.ejecutado).toBe(false);
    expect(CODIGOS.has(r.codigo as string)).toBe(true);
    expect(r.motivo).toBeTruthy();
  }
}

beforeEach(() => {
  instalarRects();
  document.body.innerHTML = "";
  ALMACEN_DOM.vaciar();
});

afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = rectOriginal;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

// ── Mapeo y plan de eventos (MappingAndPlanTests.swift, test_act.py) ──────────

describe("mapeo · cuadro ↔ puntos globales", () => {
  const principal = { id: 1, x: 0, y: 0, anchoPt: 1512, altoPt: 982, escala: 2 };

  it("el cuadro limita su lado largo a 1280", () => {
    expect(tamanoCuadro(1512, 982, 2)).toEqual([1280, 831]);
    expect(tamanoCuadro(800, 600, 1)).toEqual([800, 600]);
  });

  it("ida y vuelta, y recorta puntos fuera", () => {
    const m = new Mapeo(1280, 831, principal);
    const p = m.aGlobal(640, 415);
    expect(Math.abs(p.x - 756.6)).toBeLessThan(0.2);
    expect(Math.abs(p.y - 491.0)).toBeLessThan(0.6);
    expect(m.aCuadro(p.x, p.y)).toEqual({ x: 640, y: 415 });
    const c = m.aGlobal(-50, 99999);
    expect(c.x).toBeGreaterThan(0);
    expect(c.y).toBeLessThan(982);
  });

  it("pantalla secundaria con origen negativo", () => {
    const izq = { id: 2, x: -1920, y: -200, anchoPt: 1920, altoPt: 1080, escala: 1 };
    const m = new Mapeo(1280, 720, izq);
    const p = m.aGlobal(0, 0);
    expect(Math.abs(p.x - -1919.2)).toBeLessThan(0.1);
    expect(Math.abs(p.y - -199.25)).toBeLessThan(0.06);
    expect(m.aCuadro(10, 10)).toBeNull();
  });
});

describe("plan de eventos (plan_events)", () => {
  const m1 = new Mapeo(1512, 982, { id: 1, x: 0, y: 0, anchoPt: 1512, altoPt: 982, escala: 1 });
  const m100 = new Mapeo(100, 100, { id: 1, x: 0, y: 0, anchoPt: 100, altoPt: 100, escala: 1 });

  it("clic y doble clic", () => {
    const s = new EstadoSostenido();
    const evs = planificarEventos(linea("click 10 20"), m1, s);
    expect(evs.map((e) => e.tipo)).toEqual(["mouse_move", "mouse_down", "mouse_up"]);
    expect(evs[1].x).toBe(10.5);
    const dbl = planificarEventos(linea("double 10 20"), m1, s);
    expect(dbl.filter((e) => e.tipo === "mouse_down").map((e) => e.clic)).toEqual([1, 2]);
    expect(() => planificarEventos(linea("move 1 1"), null, s)).toThrow(SinMapeo);
  });

  it("press con un modificador mantenido", () => {
    const s = new EstadoSostenido();
    planificarEventos(linea("hold shift"), null, s);
    expect(s.banderas).toBe(0x0002_0000);
    const evs = planificarEventos(linea("press cmd+t"), null, s);
    expect(evs.map(describirEvento)).toEqual([
      "key_down(cmd=0x37) flags=0x120000",
      "key_down(t=0x11) flags=0x120000",
      "key_up(t=0x11) flags=0x120000",
      "key_up(cmd=0x37) flags=0x20000",
    ]);
  });

  it("mantener el ratón convierte move en arrastre y soltar todo libera", () => {
    const s = new EstadoSostenido();
    planificarEventos(linea("hold mouse left"), m100, s);
    expect(planificarEventos(linea("move 50 50"), m100, s)[0].tipo).toBe("mouse_drag");
    planificarEventos(linea("hold cmd"), null, s);
    expect(s.nombres).toEqual(["cmd", "mouse_left"]);
    const rel = planificarEventos(linea("release all"), null, s);
    expect(rel.map((e) => e.tipo)).toEqual(["mouse_up", "key_up"]);
    expect(s.vacio).toBe(true);
  });

  it("texto en trozos de 20 unidades UTF-16 sin partir emoji", () => {
    expect(trocearUtf16("a".repeat(45)).map((t) => t.length)).toEqual([20, 20, 5]);
    expect(trocearUtf16("\u{1F600}".repeat(11)).map((t) => t.length)).toEqual([20, 2]);
  });

  it("dirección del scroll: dy positivo baja (líneas negativas en CGEvent)", () => {
    const s = new EstadoSostenido();
    expect(planificarEventos(linea("scroll 5 5 0 120"), m100, s)[1].dy).toBe(-3);
    expect(planificarEventos(linea("scroll 5 5 0 -5"), m100, s)[1].dy).toBe(1);
  });

  it("type_refusal: una línea más larga que el tope no se teclea", () => {
    expect(rechazoPorLargo(10, 20)).toBeNull();
    expect(rechazoPorLargo(25, 20)).toMatch(/^type of 25 characters refused: .*at most 20/);
  });
});

describe("órdenes ya vistas (SeenCommands)", () => {
  it("una orden entregada otra vez no se toma dos veces", () => {
    const v = new OrdenesVistas();
    expect(["c_1", "c_2", "c_1", "c_2"].map((id) => v.tomar(id))).toEqual([true, true, false, false]);
    expect(v.repeticiones).toBe(2);
  });
  it("una sesión nueva numera desde uno otra vez", () => {
    const v = new OrdenesVistas();
    const a = v.tomar("c_1");
    v.reiniciar();
    expect(a && v.tomar("c_1")).toBe(true);
  });
  it("memoria acotada: olvida primero lo más viejo", () => {
    const v = new OrdenesVistas(2);
    expect(["a", "b", "c", "c", "b", "a"].map((id) => v.tomar(id))).toEqual([true, true, true, false, false, true]);
  });
});

// ── Tabla de elementos (ElementTableTests.swift, elements.py) ─────────────────

describe("tabla de elementos · parte pura", () => {
  const foto = (rol = "AXButton", nombre = "Send", marco: [number, number, number, number] = [10, 20, 60, 24], habilitado = true, origen = "dom"): FotoElemento =>
    ({ rol, nombre, marco, habilitado, origen });

  it("la comprobación de obsoleto mira rol, nombre y marco", () => {
    const antes = foto();
    expect(cambioElemento(antes, foto())).toBeNull();
    expect(cambioElemento(antes, foto("AXButton", "Send", [10.6, 20, 60, 24.4]))).toBeNull();
    expect(cambioElemento(antes, foto("AXButton", "Send", [10, 20, 60, 24], false))).toBeNull();
    expect(cambioElemento(antes, null)).toBe("element gone");
    expect(cambioElemento(antes, foto("AXStaticText"))).toBe("role changed");
    expect(cambioElemento(antes, foto("AXButton", "Delete"))).toBe("label changed");
    expect(cambioElemento(antes, foto("AXButton", "Send", [10, 60, 60, 24]))).toBe("frame changed");
    expect(cambioElemento(antes, foto("AXButton", "Send", [10, 20, 60, 24], true, "otro"))).toBe("element in another process");
  });

  const entrada = (role: string, x: number, y: number, accionable: boolean, ref: number, habilitado = true): EntradaElemento<number> => ({
    info: { role, title: `t${ref}`, x, y, w: 10, h: 10 },
    accionable,
    foto: foto(role, `t${ref}`, [x, y, 10, 10], habilitado),
    ref,
  });

  it("lista primero lo accionable, en orden de lectura, y recorta", () => {
    const items = [
      entrada("AXStaticText", 0, 0, false, 1),
      entrada("AXButton", 50, 100, true, 2),
      entrada("AXButton", 10, 100, true, 3),
      entrada("AXButton", 0, 0, true, 4, false),
      entrada("AXTextField", 0, 40, true, 5),
    ];
    const [todos, cortada] = numerarElementos(items);
    expect(todos.map((e) => e.ref)).toEqual([5, 3, 2, 4, 1]);
    expect(cortada).toBe(false);
    expect(todos.map((e) => e.info.n)).toEqual([1, 2, 3, 4, 5]);
    expect(todos[3].info.enabled).toBe(false);
    expect(todos[0].info.enabled).toBeUndefined();
    const [pocos, cortada2] = numerarElementos(items, 2);
    expect(pocos.map((e) => e.ref)).toEqual([5, 3]);
    expect(cortada2).toBe(true);
    expect(mismaTabla(todos, numerarElementos(items)[0])).toBe(true);
    expect(mismaTabla(todos, pocos)).toBe(false);
  });

  it("las capas abiertas van antes que los controles de detrás", () => {
    const detras = entrada("AXButton", 0, 0, true, 1);
    const enDialogo = { ...entrada("AXButton", 500, 500, true, 2), info: { ...entrada("AXButton", 500, 500, true, 2).info, layer: "dialog" as const } };
    expect(numerarElementos([detras, enDialogo])[0].map((e) => e.ref)).toEqual([2, 1]);
  });

  it("el almacén guarda las últimas tablas", () => {
    const a = new AlmacenTablas<number>(2);
    const [t] = numerarElementos([entrada("AXButton", 0, 0, true, 9)]);
    const i1 = a.agregar(t);
    const i2 = a.agregar(t);
    const i3 = a.agregar(t);
    expect(new Set([i1, i2, i3]).size).toBe(3);
    expect(a.ultima).toBe(i3);
    expect(a.buscar(i1, 1)).toBeNull();
    expect(a.buscar(i3, 1)?.ref).toBe(9);
    expect(a.buscar(i3, 2)).toBeNull();
  });

  it("líneas del prompt con el centro en píxeles o en la rejilla", () => {
    const infos = [
      { role: "AXButton", title: "Search", x: 724, y: 134, w: 20, h: 20, n: 2 },
      { role: "AXTextField", placeholder: "Nombre", value: "Jev", x: 0, y: 0, w: 100, h: 20, n: 1, enabled: false as const, layer: "dialog" as const },
    ];
    expect(lineasTabla(infos, { ancho: 1000, alto: 500 })).toEqual([
      '#2 button "Search" @734,144',
      '#1 textfield "Nombre" = "Jev" (disabled) (in open dialog) @50,10',
    ]);
    expect(lineasTabla(infos.slice(0, 1), { ancho: 2000, alto: 1000 }, "norm1000")).toEqual(['#2 button "Search" @367,144']);
  });

  it("texto del diálogo: título y textos, sin repetir, recortado", () => {
    expect(textoDialogo("Delete “Report 12”?", ["This cannot  be undone.", "This cannot be undone."])).toBe("Delete “Report 12”? This cannot be undone.");
    expect(textoDialogo("x", ["y".repeat(500)]).length).toBe(200);
  });
});

describe("tabla de elementos · DOM de StarSeed", () => {
  it("lista lo visible, con el diálogo primero, y nunca el orbe, el compañero ni los paneles", () => {
    document.body.innerHTML = `
      <button data-r="10,10,80,30">Primero</button>
      <button data-r="10,60,80,30" disabled>Apagado</button>
      <input data-r="10,110,200,30" placeholder="Clave" type="password" value="secreta">
      <div role="dialog" aria-label="¿Borrar informe?"><p>No se puede deshacer.</p><button data-r="300,300,80,30">Borrar</button></div>
      <button data-r="900,700,60,60" aria-label="Aurora" data-aurora-state="idle">orbe</button>
      <div data-companero><button data-r="500,10,40,40">compañero</button></div>
      <div data-control-directo><button data-r="600,10,40,40">Confirmar</button></div>
      <button data-r="10,900,80,30">Fuera de la vista</button>`;
    const t = publicarTablaDom();
    const nombres = t.dom.entradas.map((e) => e.info.title ?? e.info.placeholder);
    expect(nombres).toEqual(["Borrar", "Primero", "Clave", "Apagado"]);
    const borrar = t.dom.entradas[0].info;
    expect(borrar.layer).toBe("dialog");
    expect(borrar.dialog).toContain("No se puede deshacer");
    const clave = t.dom.entradas.find((e) => e.info.placeholder === "Clave")!.info;
    expect(clave.role).toBe("AXSecureTextField");
    expect(clave.value).toBeUndefined();
    expect(t.dom.entradas.find((e) => e.info.title === "Apagado")!.info.enabled).toBe(false);
    expect(t.lineas[0]).toBe('#1 button "Borrar" (in open dialog) @340,315');
    expect(t.gramatica.get(2)).toMatchObject({ role: "AXButton", title: "Primero" });
    expect(t.gramatica.table).toBe(t.id);
  });

  it("con un cuadro más pequeño los rectángulos van en sus píxeles", () => {
    document.body.innerHTML = `<button data-r="100,100,200,50">A</button>`;
    const t = publicarTablaDom({ viewport: { ancho: 1000, alto: 800 }, cuadro: { ancho: 500, alto: 400 } });
    expect(t.dom.entradas[0].info).toMatchObject({ x: 50, y: 50, w: 100, h: 25 });
  });
});

// ── Ejecutor dentro del OS (criterios de aceptación) ──────────────────────────

describe("ejecutor · dentro de StarSeed OS (DOM real)", () => {
  function preparar(puertos: Partial<PuertosEjecucion> = {}) {
    const mausbot = mausbotOk();
    const ej = new EjecutorControl(ctxOS, { mausbot, dom: { elementoEn, resaltar: () => {} }, ...puertos });
    return { ej, mausbot };
  }

  it("`press #2` pulsa el segundo botón visible y el Mausbot vuela a su rectángulo real", async () => {
    document.body.innerHTML = `<button id="b1" data-r="10,10,80,30">Uno</button><button id="b2" data-r="10,60,80,30">Dos</button>`;
    const clics = { b1: 0, b2: 0 };
    document.getElementById("b1")!.addEventListener("click", () => (clics.b1 += 1));
    document.getElementById("b2")!.addEventListener("click", () => (clics.b2 += 1));
    const { ej, mausbot } = preparar();
    const t = ej.publicarTabla();
    const r = await ej.ejecutar(linea("press #2", t.gramatica));
    expect(clics).toEqual({ b1: 0, b2: 1 });
    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "dom-press" });
    expect(r.rect).toEqual({ x: 10, y: 60, width: 80, height: 30 });
    expect(mausbot.anunciarAccion).toHaveBeenCalledTimes(1);
    expect(mausbot.anunciarAccion.mock.calls[0][0]).toMatchObject({ tipo: "click", rect: { x: 10, y: 60, width: 80, height: 30 }, deviceId: "d1" });
    expect(viaFreefall(r.via)).toBe("ax-press");
  });

  it("`type #1 \"hola\"` escribe en el campo y dispara input", async () => {
    document.body.innerHTML = `<input id="nombre" data-r="10,10,200,30" placeholder="Nombre"><button data-r="10,60,80,30">Guardar</button>`;
    const campo = document.getElementById("nombre") as HTMLInputElement;
    const eventos: string[] = [];
    campo.addEventListener("beforeinput", () => eventos.push("beforeinput"));
    campo.addEventListener("input", (e) => eventos.push(`input:${(e as InputEvent).data}`));
    campo.addEventListener("change", () => eventos.push("change"));
    const { ej } = preparar();
    const t = ej.publicarTabla();
    const r = await ej.ejecutar(linea('type #1 "hola"', t.gramatica));
    expect(campo.value).toBe("hola");
    expect(eventos).toEqual(["beforeinput", "input:hola", "change"]);
    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "dom-insert", observado: { valor: "hola" } });
    expect(document.activeElement).toBe(campo);
  });

  it("scroll down/up desplaza de verdad el contenedor bajo el punto, con su cantidad", async () => {
    document.body.innerHTML = `<div id="lista" data-r="0,0,400,300" style="overflow-y:auto"><p data-r="0,0,400,20">fila</p></div>`;
    const lista = document.getElementById("lista")!;
    Object.defineProperty(lista, "scrollHeight", { value: 2000, configurable: true });
    Object.defineProperty(lista, "clientHeight", { value: 300, configurable: true });
    const { ej } = preparar();
    const abajo = await ej.ejecutar(linea("scroll 200 150 0 240"));
    expect(lista.scrollTop).toBe(240);
    expect(abajo).toMatchObject({ ok: true, ejecutado: true, via: "dom-scroll", observado: { antes: "0,0", despues: "0,240" } });
    expect(abajo.eventos?.[1]).toMatchObject({ tipo: "scroll", dy: -6 });
    const arriba = await ej.ejecutar(linea("scroll 200 150 0 -100"));
    expect(lista.scrollTop).toBe(140);
    expect(arriba.observado).toMatchObject({ despues: "0,140" });
  });

  it("las coordenadas del cuadro se escalan al viewport (cuadro a la mitad)", async () => {
    document.body.innerHTML = `<div id="lista" data-r="0,0,400,300" style="overflow-y:auto"></div><button id="b" data-r="500,400,100,40">B</button>`;
    const lista = document.getElementById("lista")!;
    Object.defineProperty(lista, "scrollHeight", { value: 2000, configurable: true });
    Object.defineProperty(lista, "clientHeight", { value: 300, configurable: true });
    let clic: MouseEvent | null = null;
    document.getElementById("b")!.addEventListener("click", (e) => (clic = e as MouseEvent));
    const mausbot = mausbotOk();
    const ej = new EjecutorControl({ ...ctxOS, cuadro: { ancho: 512, alto: 384 } }, { mausbot, dom: { elementoEn, resaltar: () => {} } });
    await ej.ejecutar(linea("scroll 100 75 0 120"));
    expect(lista.scrollTop).toBe(240);
    const r = await ej.ejecutar(linea("click 270 210"));
    expect(r.via).toBe("dom-events");
    expect(clic).not.toBeNull();
    expect(clic!.clientX).toBe(541);
    expect(clic!.clientY).toBe(421);
  });

  it("clic derecho abre el menú contextual; doble clic dispara dblclick; los eventos son reales", async () => {
    document.body.innerHTML = `<div id="z" data-r="0,0,300,300" tabindex="0">zona</div>`;
    const z = document.getElementById("z")!;
    const vistos: string[] = [];
    for (const t of ["pointerdown", "mousedown", "mouseup", "click", "dblclick", "contextmenu"]) z.addEventListener(t, (e) => vistos.push(`${t}:${(e as MouseEvent).button}`));
    const { ej } = preparar();
    await ej.ejecutar(linea("click 50 50 right"));
    expect(vistos).toEqual(["pointerdown:2", "mousedown:2", "mouseup:2", "contextmenu:2"]);
    vistos.length = 0;
    await ej.ejecutar(linea("double 50 50"));
    expect(vistos.filter((v) => v.startsWith("click")).length).toBe(2);
    expect(vistos[vistos.length - 1]).toBe("dblclick:0");
  });

  it("arrastrar baja en el origen y suelta en el destino", async () => {
    document.body.innerHTML = `<div id="a" data-r="0,0,100,100">a</div><div id="b" data-r="400,0,100,100">b</div>`;
    const log: string[] = [];
    document.getElementById("a")!.addEventListener("mousedown", () => log.push("down:a"));
    document.getElementById("b")!.addEventListener("mouseup", () => log.push("up:b"));
    const { ej } = preparar();
    const r = await ej.ejecutar(linea("drag 50 50 450 50"));
    expect(log).toEqual(["down:a", "up:b"]);
    expect(r).toMatchObject({ ok: true, via: "dom-events", ejecutado: true });
  });

  it("type escribe en el campo con foco; sin campo con foco no finge", async () => {
    document.body.innerHTML = `<input id="c" data-r="0,0,100,30" value="ab">`;
    const c = document.getElementById("c") as HTMLInputElement;
    const { ej } = preparar();
    const sinFoco = await ej.ejecutar(linea('type "x"'));
    expect(sinFoco).toMatchObject({ ok: false, ejecutado: false, codigo: "off_target_element" });
    c.focus();
    c.setSelectionRange(1, 1);
    const r = await ej.ejecutar(linea('type "Z"'));
    expect(c.value).toBe("aZb");
    expect(r.via).toBe("dom-insert");
  });

  it("press: Enter envía el formulario, Tab mueve el foco, Retroceso borra, y los combos llevan modificadores", async () => {
    document.body.innerHTML = `<form id="f"><input id="a" data-r="0,0,100,30" value="hola"><input id="b" data-r="0,40,100,30"></form>`;
    const f = document.getElementById("f") as HTMLFormElement;
    const a = document.getElementById("a") as HTMLInputElement;
    let enviado = 0;
    f.addEventListener("submit", (e) => { e.preventDefault(); enviado += 1; });
    const teclas: string[] = [];
    a.addEventListener("keydown", (e) => teclas.push(`${e.key}${e.metaKey ? "+meta" : ""}`));
    a.focus();
    const { ej } = preparar();
    // La compuerta lee el foco real del DOM: Return en un campo puede enviar y Retroceso borra, así que
    // preguntan; con la confirmación aceptada, corren.
    const pregunta = await ej.ejecutar(linea("press return"));
    expect(pregunta).toMatchObject({ codigo: "needs_confirmation", ejecutado: false });
    expect(pregunta.motivo).toMatch(/textfield "a"/);
    expect(enviado).toBe(0);
    const ent = await ej.ejecutar(linea("press return"), { confirmado: true });
    expect(enviado).toBe(1);
    expect(ent.observado?.emulado).toBe("enviar-formulario");
    a.setSelectionRange(4, 4);
    await ej.ejecutar(linea("press delete"), { confirmado: true });
    expect(a.value).toBe("hol");
    await ej.ejecutar(linea("press cmd+a"));
    expect(teclas).toContain("a+meta");
    expect(a.selectionStart).toBe(0);
    expect(a.selectionEnd).toBe(3);
    await ej.ejecutar(linea("press tab"));
    expect(document.activeElement?.id).toBe("b");
  });

  it("hold y release: la tecla mantenida llega a los clics y soltar todo la libera", async () => {
    document.body.innerHTML = `<div id="z" data-r="0,0,300,300">z</div>`;
    let shift = false;
    document.getElementById("z")!.addEventListener("click", (e) => (shift = (e as MouseEvent).shiftKey));
    const ups: string[] = [];
    document.addEventListener("keyup", (e) => ups.push(e.key));
    const { ej } = preparar();
    await ej.ejecutar(linea("hold shift"));
    await ej.ejecutar(linea("click 10 10"));
    expect(shift).toBe(true);
    const r = await ej.ejecutar(linea("release all"));
    expect(ups).toContain("Shift");
    expect(r.observado?.soltadas).toBe("shift");
    expect(ej.dom.sostenido.vacio).toBe(true);
  });

  it("open: ruta de StarSeed, app y enlaces según la política", async () => {
    const abrir = vi.fn(async () => ({ ok: true }));
    const mausbot = mausbotOk();
    const ej = new EjecutorControl(ctxOS, { mausbot, dom: { abrir } });
    const ruta = await ej.ejecutar(linea('open "/memorias"'));
    expect(ruta).toMatchObject({ ok: true, ejecutado: true, via: "ruta", observado: { open: "seccion" } });
    expect(abrir).toHaveBeenCalledWith("seccion", "/memorias");
    const app = await ej.ejecutar(linea('open "Documentos"'));
    expect(app.via).toBe("app");
    const web = await ej.ejecutar(linea('open "https://starseed.example.org/x"'));
    expect(web).toMatchObject({ via: "pestana", observado: { open: "url" } });
    const nunca = await new EjecutorControl({ ...ctxOS, politicaEnlaces: "nunca" }, { mausbot, dom: { abrir } }).ejecutar(linea('open "https://a.org"'));
    expect(nunca).toMatchObject({ ok: false, codigo: "open_refused" });
    const pedir = await new EjecutorControl({ ...ctxOS, politicaEnlaces: "pedir" }, { mausbot, dom: { abrir } }).ejecutar(linea('open "https://a.org"'));
    expect(pedir).toMatchObject({ ok: true, ejecutado: false, codigo: "needs_confirmation" });
    expect(abrir).toHaveBeenCalledTimes(3);
  });

  it("tipos de open (OPEN_KINDS)", () => {
    expect(tipoDeAbrir("/memorias")).toEqual({ tipo: "seccion", destino: "/memorias" });
    expect(tipoDeAbrir("mailto:a@b.org")).toEqual({ tipo: "draft", destino: "mailto:a@b.org" });
    expect(tipoDeAbrir("starseed.org")).toEqual({ tipo: "url", destino: "https://starseed.org" });
    expect(tipoDeAbrir("javascript:alert(1)")).toMatchObject({ codigo: "open_scheme_refused" });
    expect(tipoDeAbrir("/../etc")).toMatchObject({ codigo: "open_not_found" });
    expect(tipoDeAbrir("Notas")).toEqual({ tipo: "app", destino: "Notas" });
  });

  it("inspect lee el texto de la región; copy lo deja en el portapapeles del dock; nunca un secreto", async () => {
    document.body.innerHTML = `<p data-r="10,10,200,20">Saldo 120</p><input type="password" data-r="10,40,200,20" value="abc"><p data-r="600,600,50,20">lejos</p>`;
    const portapapeles = vi.fn(async () => true);
    const ej = new EjecutorControl(ctxOS, { mausbot: mausbotOk(), dom: { elementoEn, portapapeles } });
    const r = await ej.ejecutar(linea("inspect 0 0 300 100"));
    expect(r).toMatchObject({ ok: true, via: "dom-read" });
    expect(r.observado?.texto).toContain("Saldo 120");
    expect(r.observado?.texto).not.toContain("abc");
    expect(r.observado?.texto).not.toContain("lejos");
    const c = await ej.ejecutar(linea("copy 0 0 300 30"));
    expect(c).toMatchObject({ ok: true, ejecutado: true, via: "clipboard" });
    expect(portapapeles).toHaveBeenCalledWith("Saldo 120");
  });

  it("wait espera de verdad con el reloj inyectado", async () => {
    const dormir = vi.fn(async () => {});
    const ej = new EjecutorControl(ctxOS, { mausbot: mausbotOk(), dom: { dormir } });
    const r = await ej.ejecutar(linea("wait 300"));
    expect(dormir).toHaveBeenCalledWith(300);
    expect(r).toMatchObject({ ok: true, via: "espera" });
  });

  it("say, done y note no tocan la pantalla ni dicen que ejecutaron", async () => {
    const ej = new EjecutorControl(ctxOS, { mausbot: mausbotOk() });
    for (const l of ['say "hola"', 'done "listo"', 'note "x"']) {
      const r = await ej.ejecutar(linea(l));
      expect(r).toMatchObject({ ok: true, ejecutado: false, via: "noop" });
    }
  });
});

describe("ejecutor · errores de Freefall en el DOM", () => {
  function preparar() {
    return new EjecutorControl(ctxOS, { mausbot: mausbotOk(), dom: { elementoEn, resaltar: () => {} } });
  }

  it("stale_target: el elemento cambió de nombre o desapareció desde la tabla", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Enviar</button>`;
    const ej = preparar();
    const t = ej.publicarTabla();
    const o = linea("press #1", t.gramatica);
    document.getElementById("b")!.textContent = "Borrar";
    // «Enviar» pregunta en la compuerta; ya aceptado, el ejecutor comprueba que sigue siendo el mismo.
    expect((await ej.ejecutar(o)).codigo).toBe("needs_confirmation");
    const r = await ej.ejecutar(o, { confirmado: true });
    expect(r).toMatchObject({ ok: false, codigo: "stale_target", observado: { detail: "label changed" } });
    document.body.innerHTML = "";
    expect((await ej.ejecutar(o, { confirmado: true })).codigo).toBe("stale_target");
  });

  it("stale_target: el elemento se movió", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Enviar</button>`;
    const ej = preparar();
    const t = ej.publicarTabla();
    document.getElementById("b")!.setAttribute("data-r", "10,200,80,30");
    expect((await ej.ejecutar(linea("press #1", t.gramatica), { confirmado: true })).observado?.detail).toBe("frame changed");
  });

  it("element_disabled: se deshabilitó después de la tabla, y nada se pulsa", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Enviar</button>`;
    let clics = 0;
    const b = document.getElementById("b") as HTMLButtonElement;
    b.addEventListener("click", () => (clics += 1));
    const ej = preparar();
    const t = ej.publicarTabla();
    b.disabled = true;
    const r = await ej.ejecutar(linea("press #1", t.gramatica), { confirmado: true });
    expect(r).toMatchObject({ ok: false, codigo: "element_disabled", via: "none" });
    expect(clics).toBe(0);
  });

  it("nunca escribe en un campo de contraseña (por #N ni con el foco)", async () => {
    document.body.innerHTML = `<input id="p" type="password" data-r="10,10,200,30" placeholder="Clave">`;
    const p = document.getElementById("p") as HTMLInputElement;
    const ej = preparar();
    const t = ej.publicarTabla();
    const r = await ej.ejecutar(linea('type #1 "1234"', t.gramatica));
    expect(r).toMatchObject({ ok: false, codigo: "secure_field" });
    p.focus();
    const r2 = await ej.ejecutar(linea('type "1234"'));
    expect(r2).toMatchObject({ ok: false, codigo: "secure_field" });
    // Una confirmación aceptada nunca abre un campo seguro: la denegación sigue en pie.
    const r3 = await ej.ejecutar(linea('type "1234"'), { confirmado: true });
    expect(r3).toMatchObject({ ok: false, codigo: "secure_field" });
    expect(p.value).toBe("");
  });

  it("el orbe, el compañero y los paneles del control directo nunca son objetivo", async () => {
    document.body.innerHTML = `
      <button id="orbe" data-r="900,700,60,60" aria-label="Aurora" data-aurora-state="idle">o</button>
      <div data-companero data-r="0,0,200,200"><button id="comp" data-r="10,10,50,50">c</button></div>
      <div data-control-directo><input id="panel" data-r="300,10,100,30"></div>`;
    let tocados = 0;
    for (const id of ["orbe", "comp", "panel"]) document.getElementById(id)!.addEventListener("click", () => (tocados += 1));
    const ej = preparar();
    expect(ej.publicarTabla().dom.entradas).toHaveLength(0);
    const r1 = await ej.ejecutar(linea("click 920 720"));
    const r2 = await ej.ejecutar(linea("click 20 20"));
    const r3 = await ej.ejecutar(linea("scroll 20 20 0 100"));
    expect([r1.codigo, r2.codigo, r3.codigo]).toEqual(["off_target_window", "off_target_window", "off_target_window"]);
    (document.getElementById("panel") as HTMLInputElement).focus();
    const r4 = await ej.ejecutar(linea('type "hola"'));
    const r5 = await ej.ejecutar(linea("press return"));
    expect([r4.codigo, r5.codigo]).toEqual(["off_target_element", "off_target_element"]);
    expect(tocados).toBe(0);
    expect((document.getElementById("panel") as HTMLInputElement).value).toBe("");
  });

  it("un punto sin nada debajo es off_target_window", async () => {
    const r = await preparar().ejecutar(linea("click 5 5"));
    expect(r).toMatchObject({ ok: false, codigo: "off_target_window" });
  });

  it("una orden #N sin tabla es bad_command", async () => {
    const tabla = { get: () => ({ role: "AXButton", title: "x", x: 0, y: 0, w: 1, h: 1 }), table: null };
    const r = await preparar().ejecutar(linea("press #1", tabla));
    expect(r).toMatchObject({ ok: false, codigo: "bad_command" });
  });

  it("deduplica por id: la misma orden entregada dos veces corre una vez", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Uno</button>`;
    let clics = 0;
    document.getElementById("b")!.addEventListener("click", () => (clics += 1));
    const ej = preparar();
    const t = ej.publicarTabla();
    const o = linea("press #1", t.gramatica);
    const a = await ej.ejecutar(o, { id: "c_000000000001" });
    const b = await ej.ejecutar(o, { id: "c_000000000001" });
    expect(clics).toBe(1);
    expect(a.ejecutado).toBe(true);
    expect(b).toMatchObject({ ok: true, ejecutado: false, repetida: true, via: "none" });
    ej.reiniciar();
    const t2 = ej.publicarTabla();
    await ej.ejecutar(linea("press #1", t2.gramatica), { id: "c_000000000001" });
    expect(clics).toBe(2);
  });

  it("ensayo: comprueba y planea, nada se envía", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Uno</button>`;
    let clics = 0;
    document.getElementById("b")!.addEventListener("click", () => (clics += 1));
    const ej = new EjecutorControl({ ...ctxOS, modo: "ensayo" }, { mausbot: mausbotOk(), dom: { elementoEn } });
    const r = await ej.ejecutar(linea("click 20 20"));
    expect(r).toMatchObject({ ok: true, ejecutado: false, via: "dry-run" });
    expect(r.eventos?.map((e) => e.tipo)).toEqual(["mouse_move", "mouse_down", "mouse_up"]);
    expect(clics).toBe(0);
  });

  it("guía: no actúa (guide_mode) pero señala #N con el Mausbot", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Uno</button>`;
    const mausbot = mausbotOk();
    const ej = new EjecutorControl({ ...ctxOS, modo: "guia" }, { mausbot, dom: { elementoEn, resaltar: () => {} } });
    const t = ej.publicarTabla();
    const r = await ej.ejecutar(linea("click 20 20"));
    expect(r).toMatchObject({ ok: false, codigo: "guide_mode" });
    const p = await ej.ejecutar(linea('point #1 "aquí"', t.gramatica));
    expect(p).toMatchObject({ ok: true, via: "overlay", cursor: { x: 50, y: 25 } });
    expect(mausbot.anunciarAccion).toHaveBeenCalledWith(expect.objectContaining({ tipo: "hover", etiqueta: "aquí" }));
  });

  it("fondo actúa sin mover el Mausbot", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Uno</button>`;
    let clics = 0;
    document.getElementById("b")!.addEventListener("click", () => (clics += 1));
    const mausbot = mausbotOk();
    const ej = new EjecutorControl({ ...ctxOS, modo: "fondo" }, { mausbot, dom: { elementoEn } });
    const t = ej.publicarTabla();
    await ej.ejecutar(linea("press #1", t.gramatica));
    expect(clics).toBe(1);
    expect(mausbot.anunciarAccion).not.toHaveBeenCalled();
  });

  it("los permisos de la neurona mandan: sin permiso, level_denied; con confirmación, nada se hace", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Uno</button>`;
    let clics = 0;
    document.getElementById("b")!.addEventListener("click", () => (clics += 1));
    const sinPermiso = { puedeActuar: async () => ({ ok: false, motivo: "agente apagado" }), anunciarAccion: vi.fn() };
    const r = await new EjecutorControl(ctxOS, { mausbot: sinPermiso, dom: { elementoEn } }).ejecutar(linea("click 20 20"));
    expect(r).toMatchObject({ ok: false, codigo: "level_denied", motivo: "agente apagado" });
    const conf = { puedeActuar: async () => ({ ok: true, requiereConfirmacion: true }), anunciarAccion: vi.fn() };
    const r2 = await new EjecutorControl(ctxOS, { mausbot: conf, dom: { elementoEn } }).ejecutar(linea("click 20 20"));
    expect(r2).toMatchObject({ ok: true, ejecutado: false, requiereConfirmacion: true, codigo: "needs_confirmation" });
    expect(clics).toBe(0);
  });

  it("parada (Esc Esc) y tu entrada gana: nada se hace", async () => {
    const a = await ejecutarOrden(linea("click 1 1"), { ...ctxOS, dobleEscActivo: true }, { mausbot: mausbotOk() });
    const b = await ejecutarOrden(linea("click 1 1"), { ...ctxOS, entradaUsuarioActiva: true }, { mausbot: mausbotOk() });
    expect([a.codigo, b.codigo]).toEqual(["stopped", "input_nack"]);
  });
});

// ── Neurona propia ────────────────────────────────────────────────────────────

describe("ejecutor · neurona propia (nativo)", () => {
  const pantalla = { id: 1, x: 0, y: 0, anchoPt: 1512, altoPt: 982, escala: 2 };
  const ctxPropia: ContextoEjecucion = { destino: "neurona-propia", modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 1280, alto: 831 }, pantalla };

  it("sin la puerta nativa: ejecutado false con motivo, y la llamada tipada preparada", async () => {
    const r = await ejecutarOrden(linea("click 640 415"), ctxPropia, {});
    expect(r).toMatchObject({ ok: false, ejecutado: false, via: "none", codigo: "native_gate_missing" });
    expect(r.motivo).toMatch(/puerta nativa/);
    expect(r.llamadaNativa?.comando).toBe(COMANDO_ENTRADA_PROPIA);
    const ev = r.llamadaNativa!.args.sobre.eventos;
    expect(ev.map((e) => e.tipo)).toEqual(["mouse_move", "mouse_down", "mouse_up"]);
    expect(Math.abs(ev[1].x! - 756.6)).toBeLessThan(0.2);
  });

  it("con puerto pero sin puerta concedida: tampoco se ejecuta", async () => {
    const invocar = vi.fn();
    const r = await ejecutarOrden(linea("press cmd+t"), ctxPropia, { nativo: { puertaPropia: () => false, invocar } });
    expect(r.codigo).toBe("native_gate_missing");
    expect(invocar).not.toHaveBeenCalled();
    expect(r.llamadaNativa?.args.sobre.eventos.map(describirEvento)[0]).toBe("key_down(cmd=0x37) flags=0x100000");
  });

  it("cuando llegue la puerta (FFS1221-09/10/11) basta con enchufarla", async () => {
    const invocar = vi.fn(async () => ({ ok: true }));
    const r = await ejecutarOrden(linea('type "hola"'), ctxPropia, { nativo: { puertaPropia: async () => true, invocar } }, { confirmado: true });
    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "nativo-propio" });
    expect(invocar).toHaveBeenCalledWith(expect.objectContaining({ comando: "control_entrada_propia" }));
    expect(r.llamadaNativa?.args.sobre).toMatchObject({ v: 1, origen: "control-directo", modo: "conducir", linea: 'type "hola"' });
  });

  it("sin puertos inyectados usa los reales: no hay puerta, lo dice", async () => {
    const r = await ejecutarOrden(linea("click 1 1"), { ...ctxPropia });
    expect(r.ejecutado).toBe(false);
    expect(r.codigo).toBe("native_gate_missing");
  });
});

// ── Otra neurona ──────────────────────────────────────────────────────────────

describe("ejecutor · otra neurona (canal remoto)", () => {
  const ctxRemoto: ContextoEjecucion = { destino: "otra-neurona", neuronaDestino: "n2", modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 1000, alto: 500 } };
  const respuesta = (ok = true, motivo = ""): RespuestaOrden => ({ tipo: "respuesta", nonce: "x", ok, motivo });

  it("click manda un toque en el punto REAL, no en el centro", async () => {
    const mandarOrden = vi.fn(async () => respuesta());
    const r = await ejecutarOrden(linea("click 100 50"), ctxRemoto, { canalRemoto: { mandarOrden } });
    expect(r).toMatchObject({ ok: true, ejecutado: true, via: "gesto-remoto" });
    const [para, nombre, args] = mandarOrden.mock.calls[0] as unknown as [string, string, { dedos: { puntos: number[][] }[] }];
    expect([para, nombre]).toEqual(["n2", "gesto"]);
    expect(args.dedos[0].puntos[0][0]).toBeCloseTo(0.1005, 4);
    expect(args.dedos[0].puntos[0][1]).toBeCloseTo(0.101, 4);
  });

  it("scroll hacia abajo desliza el dedo hacia arriba con la cantidad pedida, y hacia arriba al revés", async () => {
    const plan = ordenesRemotas(linea("scroll 500 250 0 200"), { ancho: 1000, alto: 500 });
    if ("codigo" in plan) throw new Error(plan.motivo);
    const p = (plan.ordenes[0].args.dedos as { puntos: number[][] }[])[0].puntos;
    expect(p[0][1] - p[2][1]).toBeCloseTo(0.4, 3);
    const arriba = ordenesRemotas(linea("scroll 500 250 0 -200"), { ancho: 1000, alto: 500 });
    if ("codigo" in arriba) throw new Error(arriba.motivo);
    const q = (arriba.ordenes[0].args.dedos as { puntos: number[][] }[])[0].puntos;
    expect(q[2][1] - q[0][1]).toBeCloseTo(0.4, 3);
  });

  it("type manda el texto; volumen como tecla del sistema; ruta de StarSeed como abrir-ruta", async () => {
    const mandarOrden = vi.fn(async () => respuesta());
    // Escribir sin el foco observado lo confirma la persona (FRV1221A · ALTA-5); el volumen no escribe.
    await ejecutarOrden(linea('type "hola"'), ctxRemoto, { canalRemoto: { mandarOrden } }, { confirmado: true });
    await ejecutarOrden(linea("press volumeup"), ctxRemoto, { canalRemoto: { mandarOrden } });
    await ejecutarOrden(linea('open "/memorias"'), ctxRemoto, { canalRemoto: { mandarOrden } });
    expect((mandarOrden.mock.calls as unknown as unknown[][]).map((c) => [c[1], c[2]])).toEqual([
      ["texto", { texto: "hola" }],
      ["tecla", { cual: "volumen-subir" }],
      ["abrir-ruta", { ruta: "/memorias" }],
    ]);
  });

  it("lo que el canal no sabe expresar se dice, nunca se aproxima", async () => {
    const mandarOrden = vi.fn(async () => respuesta());
    const combo = await ejecutarOrden(linea("press cmd+t"), ctxRemoto, { canalRemoto: { mandarOrden } });
    const mover = await ejecutarOrden(linea("move 10 10"), ctxRemoto, { canalRemoto: { mandarOrden } });
    const el = await ejecutarOrden(linea("press #1", { get: () => ({ role: "AXButton", title: "x", x: 0, y: 0, w: 1, h: 1 }), table: "e9" }), ctxRemoto, { canalRemoto: { mandarOrden } });
    expect([combo.codigo, mover.codigo, el.codigo]).toEqual(["no_remote_mapping", "no_remote_mapping", "bad_command"]);
    expect(mandarOrden).not.toHaveBeenCalled();
  });

  it("sin cuadro no hay mapeo; con nivel ver no se controla; un rechazo remoto es remote_failed", async () => {
    const mandarOrden = vi.fn(async () => respuesta(false, "no-autorizado"));
    const sin = await ejecutarOrden(linea("click 1 1"), { ...ctxRemoto, cuadro: null }, { canalRemoto: { mandarOrden } });
    expect(sin.codigo).toBe("no_frame_mapping");
    const ver = await ejecutarOrden(linea("click 1 1"), { ...ctxRemoto, modo: "conducir", nivelDestino: "ver" }, { canalRemoto: { mandarOrden } });
    expect(ver.codigo).toBe("level_denied");
    const mal = await ejecutarOrden(linea("click 1 1"), ctxRemoto, { canalRemoto: { mandarOrden } });
    expect(mal).toMatchObject({ ok: false, codigo: "remote_failed" });
    expect(mal.motivo).toContain("no-autorizado");
  });
});

// ── Forma de todos los resultados ─────────────────────────────────────────────

describe("ejecutor · cada resultado lleva via y, si falla, un código", () => {
  it("en los tres destinos y con órdenes de todo tipo", async () => {
    document.body.innerHTML = `<button id="b" data-r="10,10,80,30">Uno</button><input id="i" data-r="10,60,100,30">`;
    const puertos: PuertosEjecucion = {
      mausbot: mausbotOk(),
      dom: { elementoEn, abrir: async () => ({ ok: true }), dormir: async () => {}, portapapeles: async () => true, resaltar: () => {} },
      canalRemoto: { mandarOrden: async () => ({ tipo: "respuesta", nonce: "x", ok: true, motivo: "" }) },
    };
    const lineas = [
      "click 20 20", "click 900 900", "double 20 20", "move 20 20", "drag 20 20 30 70", "scroll 20 20 0 100", 'type "x"',
      "press return", "press cmd+t", "hold shift", "release shift", "release all", "wait 10", 'open "/memorias"', 'open "Notas"',
      "inspect 0 0 100 100", "copy 0 0 100 100", 'say "hola"', 'done "ok"', "point 10 10", "circle 50 50 10",
    ];
    const contextos: ContextoEjecucion[] = [
      ctxOS,
      { destino: "neurona-propia", modo: "conducir", nivelDestino: "controlar" },
      { destino: "otra-neurona", neuronaDestino: "n2", modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 1024, alto: 768 } },
      { ...ctxOS, modo: "guia" },
      { ...ctxOS, modo: "ensayo" },
    ];
    let n = 0;
    for (const ctx of contextos) {
      const ej = new EjecutorControl(ctx, puertos);
      for (const l of lineas) {
        const p = parsearLinea(l, { ancho: 1024, alto: 768 });
        if (!p || p.tipo !== "orden") continue;
        comprobarForma(await ej.ejecutar(p));
        n += 1;
      }
    }
    expect(n).toBeGreaterThan(90);
  });
});

// ── Conexión con la sesión ────────────────────────────────────────────────────

describe("ejecutor · conexión con SesionControl", () => {
  it("una sesión dentro del OS pulsa de verdad el elemento #N de la tabla publicada", async () => {
    document.body.innerHTML = `<button id="a" data-r="10,10,80,30">A</button><button id="b" data-r="10,60,80,30">B</button>`;
    let clics = 0;
    document.getElementById("b")!.addEventListener("click", () => (clics += 1));
    const mausbot = mausbotOk();
    const tabla = publicarTablaDom();
    const sesion = new SesionControl({
      planificador: crearPlanificadorFalso(["press #2"]),
      decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false }),
      compuerta: async (a, c) => pasarCompuerta(a, c),
      ejecutor: ejecutorDeSesion({ ...ctxOS }, { mausbot, dom: { elementoEn, resaltar: () => {} } }),
      modo: "conducir",
      nivelDestino: "controlar",
      elementos: tabla.gramatica,
    });
    const r = await sesion.iniciar("necesito guardar lo que hay en el segundo botón");
    expect(r.estado).toBe("completada");
    expect(clics).toBe(1);
    expect(r.ordenesEjecutadas[0].ejecutada).toBe(true);
  });

  it("un fallo del ejecutor llega a la sesión con su código", async () => {
    const sesion = new SesionControl({
      planificador: crearPlanificadorFalso(["click 5 5"]),
      decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false }),
      compuerta: async (a, c) => pasarCompuerta(a, c),
      ejecutor: ejecutorDeSesion(ctxOS, { mausbot: mausbotOk(), dom: { elementoEn } }),
      modo: "conducir",
      nivelDestino: "controlar",
    });
    const r = await sesion.iniciar("pulsa en la nada");
    // Un fallo de una línea vuelve al modelo con su código (Freefall `(error: code)`); no tumba la sesión.
    expect(r.final).not.toBe("error");
    expect(r.ordenesEjecutadas[0].error).toMatch(/^off_target_window: /);
    expect(r.plan[0]).toMatchObject({ codigo: "off_target_window", ejecutada: false });
    expect(r.confirmadas[0]).toBe("click 5 5 (error: off_target_window)");
  });
});
