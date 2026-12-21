/**
 * FGR1221A · Gramática completa y parser en flujo (paquete FFS1221-01).
 * Vectores adaptados de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * tests/test_commands.py, test_coordinates.py, test_elements.py, test_draw.py, test_open_links.py
 * y una muestra del fixture de paridad clients/brain/lines/tests/fixtures/lines_cases.json.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  ParserLineas,
  parsearLinea,
  parsearTodo,
  tablaDeElementos,
  comoSeEscribio,
  espacioCoordenadas,
  espacioDeModelo,
  esOrden,
  esRechazo,
  esDeGuia,
  esMutante,
  entrecomillar,
  MUTANTES,
  VERBOS_GUIA,
  VERBOS_REF_ELEMENTO,
  type Orden,
  type Parseado,
  type OpcionesLinea,
  type ElementoTabla,
} from "../gramatica";
import { normalizarTecla, parsearCombo } from "../gramatica-teclas";
import { pideSecreto, quitarEnlaces, esLegado, TODOS_VERBOS_DIBUJO } from "../gramatica-dibujo";
import { SesionControl, crearPlanificadorFalso, accionDeOrden, parsearOrden, esOrdenInstantanea, type Planificador } from "../sesion";

// ── Ayudantes ──────────────────────────────────────────────────────────────────

function orden(linea: string, op: OpcionesLinea = {}): Orden {
  const p = parsearLinea(linea, op);
  if (!p || !esOrden(p)) throw new Error(`se esperaba una orden para ${linea}: ${JSON.stringify(p)}`);
  return p;
}
function rechazo(linea: string, op: OpcionesLinea = {}): string {
  const p = parsearLinea(linea, op);
  if (!p || !esRechazo(p)) throw new Error(`se esperaba bad_command para ${linea}: ${JSON.stringify(p)}`);
  return p.motivo;
}
const args = (o: Orden): Record<string, unknown> => o.args as Record<string, unknown>;
const unica = (texto: string, ancho: number, alto: number): Orden => {
  const fuera = parsearTodo(texto, { ancho, alto, espacio: "norm1000" });
  expect(fuera).toHaveLength(1);
  const p = fuera[0];
  if (!esOrden(p)) throw new Error(JSON.stringify(p));
  return p;
};

// Tabla de elementos de test_elements.py.
const CAMPO: ElementoTabla = { role: "AXTextField", placeholder: "Search", id: "search-field", x: 4, y: 10, w: 80, h: 16 };
const BUSCAR: ElementoTabla = { role: "AXButton", title: "Search", id: "search-button", x: 90, y: 10, w: 30, h: 16 };
const ENVIAR: ElementoTabla = { role: "AXButton", title: "Send", id: "send-button", x: 4, y: 60, w: 30, h: 16 };

// Tamaño del cuadro de test_draw.py.
const W = 128;
const H = 96;
const dibujo = (linea: string, op: OpcionesLinea = {}) => parsearLinea(linea, { ancho: W, alto: H, ...op });

// ── test_commands.py ───────────────────────────────────────────────────────────

describe("gramática · verbos y formas (test_commands)", () => {
  it("límites numéricos: números gigantes son bad_command y los decimales redondean", () => {
    for (const prefijo of ["wait ", "click 0 0 x", "task activate ", "scroll 0 0 0 "]) {
      expect(parsearLinea(prefijo + "9".repeat(5000))?.tipo).toBe("bad_command");
    }
    expect(args(orden("move 2.5 3.5"))).toEqual({ x: 2, y: 4 });
  });

  it("texto entre comillas cortado se rechaza (unterminated)", () => {
    for (const l of ['type "rm -rf ~/Doc', 'say "half', "type 'x", 'type "', 'done "all good', 'task add "x']) {
      expect(rechazo(l)).toContain("unterminated");
    }
    expect(args(orden('type "say \\"hi\\""'))).toEqual({ text: 'say "hi"' });
    expect(args(orden("say 'it's fine'"))).toEqual({ text: "it's fine" });
    expect(args(orden("say don't stop"))).toEqual({ text: "don't stop" });
  });

  it("verbos básicos", () => {
    expect(args(orden("move 10 20"))).toEqual({ x: 10, y: 20 });
    expect(args(orden("click 5 6"))).toEqual({ x: 5, y: 6, button: "left", count: 1 });
    expect(args(orden("click 5 6 right x2"))).toEqual({ x: 5, y: 6, button: "right", count: 2 });
    expect(orden("double 1 2").verbo).toBe("double");
    expect(args(orden("drag 1 2 3 4"))).toEqual({ x1: 1, y1: 2, x2: 3, y2: 4 });
    expect(args(orden("scroll 100 200 0 300"))).toEqual({ x: 100, y: 200, dx: 0, dy: 300 });
    expect(args(orden('type "hello world"'))).toEqual({ text: "hello world" });
    expect(args(orden("press cmd+shift+t"))).toEqual({ keys: ["cmd", "shift", "t"] });
    expect(args(orden("press Enter"))).toEqual({ keys: ["return"] });
    expect(args(orden("hold shift"))).toEqual({ key: "shift", modifier: true });
    expect(args(orden("release shift")).key).toBe("shift");
    expect(args(orden("wait 250"))).toEqual({ ms: 250 });
    expect(args(orden("inspect 1 2 30 40"))).toEqual({ x: 1, y: 2, w: 30, h: 40 });
    expect(args(orden('say "on it"'))).toEqual({ text: "on it" });
    expect(args(orden('done "searched"'))).toEqual({ text: "searched" });
    expect(args(orden('note "remember"'))).toEqual({ text: "remember" });
    expect(args(orden('task add "buy milk"'))).toEqual({ op: "add", text: "buy milk" });
    expect(args(orden("task activate 3"))).toEqual({ op: "activate", id: 3 });
    expect(args(orden("task done 3"))).toEqual({ op: "done", id: 3 });
  });

  it("formas tolerantes (viñetas, paréntesis, comillas tipográficas, alias)", () => {
    expect(args(orden("- click 10, 20")).x).toBe(10);
    expect(args(orden("1. click(10, 20)")).y).toBe(20);
    expect(args(orden("`press cmd+l`")).keys).toEqual(["cmd", "l"]);
    expect(args(orden("click 10.6 20.2"))).toEqual({ x: 11, y: 20, button: "left", count: 1 });
    expect(args(orden("type “smart quotes”")).text).toBe("smart quotes");
    expect(args(orden('type "line\\nbreak \\"q\\""')).text).toBe('line\nbreak "q"');
    expect(args(orden("press cmd + l")).keys).toEqual(["cmd", "l"]);
    expect(orden("hotkey cmd+t").verbo).toBe("press");
    expect(orden("doubleclick 3 4").verbo).toBe("double");
  });

  it("alias de verbos en español (extensión StarSeed)", () => {
    expect(orden("clic 5 6").verbo).toBe("click");
    expect(orden('escribe "hola"').verbo).toBe("type");
    expect(orden("pulsa cmd+t").verbo).toBe("press");
    expect(orden("espera 200").verbo).toBe("wait");
    expect(orden('termina "listo"').verbo).toBe("done");
    expect(parsearLinea("clic 5 6", { aliasEspanol: false })).toBeNull();
  });

  it("la prosa se ignora (null)", () => {
    for (const l of ["I will open the browser now.", "Move the mouse to the search box", "Type the query into the box", "", "# comment"]) {
      expect(parsearLinea(l)).toBeNull();
    }
  });

  it("líneas inválidas devuelven bad_command, nunca lanzan", () => {
    expect(parsearLinea("click 10")?.tipo).toBe("bad_command");
    expect(parsearLinea("press cmd+notakey")?.tipo).toBe("bad_command");
    expect(parsearLinea("wait 999999")?.tipo).toBe("bad_command");
    expect(parsearLinea("click 2000 10", { ancho: 1280, alto: 800 })?.tipo).toBe("bad_command");
    expect(parsearLinea("click 1 2 sideways")?.tipo).toBe("bad_command");
    expect(parsearLinea("task activate abc")?.tipo).toBe("bad_command");
    expect(parsearLinea('type ""')?.tipo).toBe("bad_command");
    const r = parsearLinea("click 10", { indice: 7 });
    expect(r).toMatchObject({ tipo: "bad_command", raw: "click 10", indice: 7 });
    for (const raro of ["\u0000", "click \u0000 1", "press +++", "scroll", "drag 1 2 3", "\uFFFF".repeat(50)]) {
      expect(() => parsearLinea(raro)).not.toThrow();
    }
  });

  it("el parser en flujo solo emite líneas completas", () => {
    const p = new ParserLineas({ ancho: 1280, alto: 800 });
    expect(p.alimentar("click 1")).toEqual([]);
    expect(p.alimentar("0 20\npre").length).toBe(1);
    expect(p.buffer).toBe("pre");
    const fuera = p.alimentar('ss return\ntype "a');
    expect(fuera.map((c) => (esOrden(c) ? c.verbo : c.tipo))).toEqual(["press"]);
    const fin = p.alimentar('b"\n');
    expect(esOrden(fin[0]) && args(fin[0]).text).toBe("ab");
    expect(p.cerrar()).toEqual([]);
  });

  it("trozo cortado a mitad de línea (y a mitad de un carácter compuesto)", () => {
    const p = new ParserLineas({ ancho: 1280, alto: 800 });
    const trozos = ["cli", "ck 6", "40 4", "00\ntype \"señ", "al\"", "\npress cm", "d+", "t\n"];
    const todas: Parseado[] = [];
    for (const t of trozos) todas.push(...p.alimentar(t));
    todas.push(...p.cerrar());
    expect(todas.map((o) => (esOrden(o) ? o.raw : o.tipo))).toEqual(["click 640 400", 'type "señal"', "press cmd+t"]);
    expect(todas.map((o) => o.indice)).toEqual([0, 1, 2]);
  });

  it("bloques de código y la última línea sin salto", () => {
    const fuera = parsearTodo('```\nclick 1 2\npress return\n```\ndone "ok"');
    expect(fuera.map((c) => (esOrden(c) ? c.verbo : c.tipo))).toEqual(["click", "press", "done"]);
    expect(fuera.map((c) => c.indice)).toEqual([0, 1, 2]);
  });

  it("la prosa entre órdenes queda en `prosa`", () => {
    const p = new ParserLineas();
    p.alimentar("Voy a abrir el buscador.\nclick 1 2\nY luego escribo.\n");
    expect(p.prosa).toEqual(["Voy a abrir el buscador.", "Y luego escribo."]);
    expect(p.cuenta).toBe(1);
  });

  it("entrecomillar ida y vuelta", () => {
    for (const t of ['a "b" c', "línea\nnueva", "tab\there", "\\barra"]) {
      expect(args(orden(`type ${entrecomillar(t)}`)).text).toBe(t);
    }
  });
});

// ── test_coordinates.py ───────────────────────────────────────────────────────

describe("gramática · rejilla 0-1000 (test_coordinates)", () => {
  it("los puntos de la rejilla caen en el recorte de la app", () => {
    const campo = unica("click 414 384 left\n", 872, 576);
    expect([args(campo).x, args(campo).y]).toEqual([361, 221]);
    expect(campo.raw).toBe("click 361 221 left");
    expect(campo.fuente).toBe("click 414 384 left");
    const boton = unica("click 858 384 left\n", 872, 576);
    expect([args(boton).x, args(boton).y]).toEqual([748, 221]);
  });

  it("y en el cuadro completo", () => {
    const campo = unica("click 809 786 left\n", 1280, 831);
    expect([args(campo).x, args(campo).y]).toEqual([1035, 653]);
    expect(campo.raw).toBe("click 1035 653 left");
  });

  it("en píxeles no cambia nada", () => {
    const [p] = parsearTodo("click 414 384 left\n", { ancho: 872, alto: 576, espacio: "pixels" });
    if (!esOrden(p)) throw new Error("orden");
    expect([args(p).x, args(p).y]).toEqual([414, 384]);
    expect(p.fuente).toBeNull();
    expect(comoSeEscribio(p)).toBe(p.raw);
  });

  it("bordes de la rejilla", () => {
    const borde = unica("click 1000 1000\n", 872, 576);
    expect([args(borde).x, args(borde).y]).toEqual([871, 575]);
    const origen = unica("move 0 0\n", 872, 576);
    expect([args(origen).x, args(origen).y]).toEqual([0, 0]);
    const [malo] = parsearTodo("click 1200 5\n", { ancho: 1280, alto: 831, espacio: "norm1000" });
    expect(malo.tipo).toBe("bad_command");
  });

  it("drag, inspect y scroll se convierten (la cantidad del scroll no)", () => {
    const d = unica("drag 0 500 1000 500\n", 872, 576);
    expect(d.args).toEqual({ x1: 0, y1: 288, x2: 871, y2: 288 });
    expect(d.raw).toBe("drag 0 288 871 288");
    expect(unica("inspect 500 500 100 50\n", 872, 576).args).toEqual({ x: 436, y: 288, w: 87, h: 29 });
    const s = unica("scroll 500 500 0 300\n", 872, 576);
    expect([args(s).x, args(s).y, args(s).dx, args(s).dy]).toEqual([436, 288, 0, 300]);
    expect(unica("click 500 500 right x2\n", 872, 576).raw).toBe("click 436 288 right x2");
  });

  it.each(["pen", "marker"])("la tinta %s en rejilla sigue el mismo camino que los puntos absolutos", (herramienta) => {
    const linea = `${herramienta} 0 0` + " 1 1".repeat(12) + " -12 -12 @path keep";
    const tinta = unica(linea, 320, 180);
    const trazo = unica("stroke " + Array.from({ length: 13 }, (_, n) => `${n} ${n}`).join(" ") + " 0 0", 320, 180);
    let x = args(tinta).x as number;
    let y = args(tinta).y as number;
    const puntos = [[x, y]];
    for (const [dx, dy] of args(tinta).moves as number[][]) {
      x += dx;
      y += dy;
      puntos.push([x, y]);
    }
    expect(puntos).toEqual(args(trazo).pts);
    expect(comoSeEscribio(tinta)).toBe(linea);
    expect(tinta.raw.endsWith("@path keep")).toBe(true);
  });

  it.each([
    "pen 900 500 100 0 -1000 0",
    "marker 500 900 0 100 0 -1000",
    'box 990 990 11 11 "Corner"',
    "highlight 999 500 2 200",
    "ellipse 990 990 11 11",
    "erase 999 500 2 200",
  ])("el dibujo en el borde de la rejilla vuelve a leerse en píxeles: %s", (linea) => {
    const d = unica(linea, 1280, 720);
    const otra = parsearLinea(d.raw, { ancho: 1280, alto: 720 });
    if (!otra || !esOrden(otra)) throw new Error(JSON.stringify(otra));
    expect(otra.args).toEqual(d.args);
    expect(comoSeEscribio(d)).toBe(linea);
  });

  it.each(["line", "arrow"])("%s con los dos extremos en un píxel se rechaza", (herramienta) => {
    const linea = `${herramienta} 100 100 101 100`;
    const [primera, segunda] = parsearTodo(linea + "\nclick 500 500", { ancho: 320, alto: 180, espacio: "norm1000" });
    expect(primera).toMatchObject({ tipo: "bad_command", raw: linea, indice: 0 });
    expect(segunda).toMatchObject({ raw: "click 160 90 left", indice: 1 });
  });

  it.each([
    ["pen 100 100 300 200 -100 50", 1, 1],
    ["marker 500 500 1 0 0 1", 320, 180],
  ] as const)("tinta que se queda en un píxel se rechaza: %s", (linea, ancho, alto) => {
    const [primera, segunda] = parsearTodo(linea + "\nclick 500 500", { ancho, alto, espacio: "norm1000" });
    expect(primera.tipo).toBe("bad_command");
    expect(esRechazo(primera) && primera.motivo).toContain("longer than one pixel");
    expect(primera.indice).toBe(0);
    expect(segunda).toMatchObject({ tipo: "orden", indice: 1 });
  });

  it("las líneas sin puntero pasan tal cual", () => {
    const t = unica('type "Jev"\n', 872, 576);
    expect(t.raw).toBe('type "Jev"');
    expect(t.fuente).toBeNull();
  });

  it("un espacio desconocido o una rejilla sin tamaño rechazan todo en vez de lanzar", () => {
    // Freefall lanza ValueError; aquí la configuración inválida convierte cada línea en bad_command.
    const raro = new ParserLineas({ ancho: 10, alto: 10, espacio: "percent" as never });
    expect(raro.errorConfiguracion).toContain("unknown coordinate space");
    for (const [w, h] of [[null, 576], [872, null], [null, null], [0, 576], [872, 0]] as const) {
      const p = new ParserLineas({ ancho: w, alto: h, espacio: "norm1000" });
      expect(p.errorConfiguracion).toContain("width and height");
      const [r] = parsearTodo("click 414 384\n", { ancho: w, alto: h, espacio: "norm1000" });
      expect(r.tipo).toBe("bad_command");
    }
  });

  it("en píxeles sin tamaño de cuadro sigue funcionando", () => {
    const [p] = parsearTodo("click 414 384\n", { espacio: "pixels" });
    expect(esOrden(p) && args(p).x).toBe(414);
  });

  it("convenciones por modelo y configuración", () => {
    expect(espacioDeModelo("gemini-3.1-flash-lite")).toBe("norm1000");
    expect(espacioDeModelo("google/gemini-3.1-flash-lite")).toBe("norm1000");
    expect(espacioDeModelo("qwen3-vl:4b-instruct")).toBe("norm1000");
    expect(espacioDeModelo("Qwen/Qwen3-VL-8B-Instruct-GGUF")).toBe("norm1000");
    expect(espacioDeModelo("qwen/qwen3-vl-32b-instruct")).toBe("norm1000");
    expect(espacioDeModelo("qwen2.5vl:7b")).toBe("pixels");
    expect(espacioDeModelo("qwen3:4b")).toBe("pixels");
    expect(espacioDeModelo("bitnet-b1.58-2b")).toBe("pixels");
    const gem = { espacioCoordenadas: "norm1000" };
    expect(espacioCoordenadas(gem, "pixels")).toBe("pixels");
    expect(espacioCoordenadas(gem, "auto")).toBe("norm1000");
    expect(espacioCoordenadas(null)).toBe("pixels");
    expect(espacioCoordenadas(gem, "percent")).toHaveProperty("error");
  });

  it("las teclas de menús por teclado se leen", () => {
    for (const l of ["press cmd+shift+/", "press cmd+,", "press down", "press return"]) {
      expect(parsearLinea(l)?.tipo).toBe("orden");
    }
  });
});

// ── test_elements.py ──────────────────────────────────────────────────────────

describe("gramática · elementos #N (test_elements)", () => {
  const t = tablaDeElementos({ 1: CAMPO, 2: BUSCAR, 3: ENVIAR }, "t1");

  it("las líneas #N se leen contra la tabla", () => {
    const p = orden("press #2", { elementos: t });
    expect(p.verbo).toBe("el_press");
    expect(args(p).el).toBe(2);
    expect(args(p).table).toBe("t1");
    expect((args(p).element as ElementoTabla).title).toBe("Search");
    const c = orden("click #3", { elementos: t });
    expect(c.verbo).toBe("el_press");
    expect(c.raw).toBe("press #3");
    expect(comoSeEscribio(c)).toBe("click #3");
    const ty = orden('type #1 "Jev \\"x\\"\\n"', { elementos: t });
    expect(ty.verbo).toBe("el_type");
    expect(args(ty).text).toBe('Jev "x"\n');
    expect(args(orden(ty.raw, { elementos: t })).text).toBe(args(ty).text);
    expect(orden("focus #1", { elementos: t }).verbo).toBe("el_focus");
    expect(orden("- press #2", { elementos: t }).verbo).toBe("el_press");
    expect(orden("`press #2`", { elementos: t }).verbo).toBe("el_press");
  });

  it("sin tabla usable se rechazan", () => {
    const td = tablaDeElementos({ 1: CAMPO, 2: { ...BUSCAR, enabled: false } }, "t1");
    for (const [linea, por] of [
      ["press #2", "no element table"],
      ["press #9", "no element #9"],
      ["press #2 left", "no options"],
      ["rightclick #2", "no options"],
      ["type #1 Jev", "quoted text"],
      ["focus 3", "needs #N"],
    ] as const) {
      expect(rechazo(linea, { elementos: por === "no element table" ? null : td })).toContain(por);
    }
    expect(rechazo("press #2", { elementos: td })).toContain("disabled");
    expect(parsearLinea("Focus on the search field")).toBeNull();
    expect(orden("press return", { elementos: td }).verbo).toBe("press");
    expect(args(orden('type "#1 hello"', { elementos: td })).text).toBe("#1 hello");
  });

  it("el parser en flujo lleva la tabla también en rejilla", () => {
    const p = new ParserLineas({ ancho: 128, alto: 96, espacio: "norm1000", elementos: tablaDeElementos({ 1: CAMPO, 2: BUSCAR }, "t1") });
    const [a, b] = p.alimentar("press #2\nclick 500 500\n");
    expect(esOrden(a) && a.verbo).toBe("el_press");
    expect(esOrden(b) && [args(b).x, args(b).y]).toEqual([64, 48]);
  });
});

// ── test_draw.py ──────────────────────────────────────────────────────────────

describe("gramática · dibujo y tinta (test_draw)", () => {
  it("cada forma da una línea canónica que se vuelve a leer igual", () => {
    const casos: Record<string, [string, Record<string, unknown>]> = {
      'box 10 10 50 20 "Save" @s color=red keep': ["box", { x: 10, y: 10, w: 50, h: 20, label: "Save", id: "s", color: "red", keep: true }],
      "rect 1 1 5 5": ["box", { x: 1, y: 1, w: 5, h: 5 }],
      "ellipse 10 10 30 20": ["ellipse", { x: 10, y: 10, w: 30, h: 20 }],
      "line 0 0 50 50 width=6": ["line", { x1: 0, y1: 0, x2: 50, y2: 50, width: 6 }],
      'arrow 10 80 40 18 "Go" straight': ["arrow", { x1: 10, y1: 80, x2: 40, y2: 18, label: "Go", straight: true }],
      "stroke 1 1 20 20 40 5 speed=slow": ["stroke", { pts: [[1, 1], [20, 20], [40, 5]], speed: 300 }],
      'step 2 40 40 "Then this"': ["step", { n: 2, x: 40, y: 40, label: "Then this" }],
      'label 30 30 "Here" icon=star.fill': ["label", { x: 30, y: 30, text: "Here", icon: "star.fill" }],
      'text 10 10 "hi" blue': ["text", { x: 10, y: 10, text: "hi", color: "blue" }],
      "pen 10 10 20 0 0 20 speed=fast width=3": ["pen", { x: 10, y: 10, moves: [[20, 0], [0, 20]], speed: 1600, width: 3 }],
      "highlighter 5 5 40 0": ["marker", { x: 5, y: 5, moves: [[40, 0]] }],
      "erase @s": ["erase", { id: "s" }],
      "erase 0 0 10 10": ["erase", { x: 0, y: 0, w: 10, h: 10 }],
      'answer "## Steps\\n1. Open\\n2. Click"': ["answer", { text: "## Steps\n1. Open\n2. Click" }],
      "answer the search is at the top": ["answer", { text: "the search is at the top" }],
      "ink box 1 1 5 5": ["box", { x: 1, y: 1, w: 5, h: 5 }],
    };
    for (const [linea, [verbo, a]] of Object.entries(casos)) {
      const p = dibujo(linea);
      if (!p || !esOrden(p)) throw new Error(`${linea}: ${JSON.stringify(p)}`);
      expect([p.verbo, p.args], linea).toEqual([verbo, a]);
      const otra = dibujo(p.raw);
      if (!otra || !esOrden(otra)) throw new Error(p.raw);
      expect([otra.verbo, otra.args, otra.raw]).toEqual([p.verbo, p.args, p.raw]);
    }
    expect(dibujo("pen 10 10 20 0 0 20 speed=fast width=3")?.raw).toBe("pen 10 10 20 0 0 20 width=3 speed=1600");
    const card = dibujo('card 30 30 "Line one\\nLine two"');
    expect(card && esOrden(card) && args(card).text).toBe("Line one\nLine two");
  });

  it("las formas sobre elementos necesitan la tabla del turno", () => {
    const t = tablaDeElementos({ 1: CAMPO, 2: BUSCAR, 3: { ...ENVIAR, enabled: false } }, "t1");
    const box = dibujo('box #2 "Search" color=#ff3b30cc', { elementos: t });
    if (!box || !esOrden(box)) throw new Error("box");
    expect([box.verbo, args(box).el, args(box).table, box.raw]).toEqual(["el_box", 2, "t1", 'box #2 "Search" color=#ff3b30cc']);
    const paso = dibujo('step 3 #1 "Type"', { elementos: t });
    expect(paso && esOrden(paso) && args(paso).n).toBe(3);
    expect(dibujo('answer #1 "That one"', { elementos: t })).toMatchObject({ verbo: "el_answer" });
    expect(dibujo("box #3", { elementos: t })).toMatchObject({ verbo: "el_box" });
    for (const v of ["el_box", "el_step", "el_answer"]) expect(VERBOS_REF_ELEMENTO.has(v)).toBe(true);
    for (const [linea, por] of [["box #9", "no element #9"], ["line #1", "not #N"]] as const) {
      const r = dibujo(linea, { elementos: t });
      expect(r && esRechazo(r) && r.motivo).toContain(por);
    }
    const sin = dibujo("box #1", { elementos: null });
    expect(sin && esRechazo(sin) && sin.motivo).toContain("no element table");
  });

  it("las líneas se comprueban", () => {
    const casos: [string, string][] = [
      ["box 100 90 50 20", "runs outside screenshot"],
      ["box 1 1 0 5", "positive W H"],
      ["pen 120 10 50 0", "runs outside screenshot at 170,10"],
      ["stroke 1 1", "2-48 points"],
      ["stroke 1 1 200 1", "outside screenshot"],
      ["box 1 1 5 5 frobnicate", "unknown box option"],
      ["box 1 1 5 5 color=chartreuse", "unknown color"],
      ["box 1 1 5 5 @no!", "bad id"],
      ["step 0 5 5", "1-99"],
      ["step 100 5 5", "1-99"],
      ["line 1 1 1 1", "two different points"],
      ["label 5 5", "label needs"],
      ['label 5 5 "' + "x".repeat(121) + '"', "1-120 printable"],
      ['answer "' + "x".repeat(4001) + '"', "4000"],
      ['card 5 5 "' + "x".repeat(601) + '"', "600"],
      ["erase 1 1 5 5 @x", "erase needs"],
      ["line 0 0 5 5 width=30", "width must be"],
      ["pen 1 1 2 2 speed=9", "speed must be"],
      ["box 1 1 5 5 speed=fast", "unknown box option"],
      ['label 5 5 "open', "unterminated"],
      ["pen 1 1 " + "1 0 ".repeat(65), "1-64 moves"],
      ["circle 64 48 200", "larger than the screenshot"],
    ];
    for (const [linea, por] of casos) {
      const r = dibujo(linea);
      expect(r?.tipo, linea).toBe("bad_command");
      expect(r && esRechazo(r) && r.motivo, linea).toContain(por);
    }
    for (const prosa of [
      "Step 1: open settings",
      "Label the field",
      "Line 3 of the file",
      "Text me later",
      "Answer the question",
      "Erase the field",
      "Box it up",
      "Pen the note",
      "clear the field first",
    ]) {
      expect(dibujo(prosa), prosa).toBeNull();
    }
  });

  it("dibujar muestra y nunca actúa", () => {
    for (const l of ["box 1 1 5 5", "pen 1 1 2 2", 'answer "x"', "erase @a", 'step 1 5 5 "a"', "clear", "marker 1 1 3 0"]) {
      const p = dibujo(l);
      if (!p || !esOrden(p)) throw new Error(l);
      expect(VERBOS_GUIA.has(p.verbo) && !MUTANTES.has(p.verbo), l).toBe(true);
      expect(esDeGuia(p) && !esMutante(p)).toBe(true);
    }
    for (const v of TODOS_VERBOS_DIBUJO) expect(MUTANTES.has(v)).toBe(false);
  });

  it("la rejilla escala los dibujos como los clics", () => {
    const p = new ParserLineas({ ancho: 1000, alto: 500, espacio: "norm1000" });
    const [box, pen, stroke, step, answer] = p.alimentar(
      'box 100 100 200 200 "Here"\npen 100 100 100 100\nstroke 0 0 500 500\nstep 1 500 500\nanswer 500 500 "x"\n',
    ) as Orden[];
    expect(box.args).toEqual({ x: 100, y: 50, w: 200, h: 100, label: "Here" });
    expect(box.raw).toBe('box 100 50 200 100 "Here"');
    expect(comoSeEscribio(box)).toBe('box 100 100 200 200 "Here"');
    expect(args(pen).moves).toEqual([[100, 50]]);
    expect([args(pen).x, args(pen).y]).toEqual([100, 50]);
    expect(args(stroke).pts).toEqual([[0, 0], [500, 250]]);
    expect([args(step).x, args(step).y, args(answer).x, args(answer).y]).toEqual([500, 250, 500, 250]);
  });

  it("líneas de legado (circle, clear, highlight) van a todo cliente", () => {
    for (const l of ["circle 40 18 12", "clear", "highlight 4 10 80 16"]) expect(esLegado(orden(l, { ancho: W, alto: H }))).toBe(true);
    expect(esLegado(orden("box 1 1 5 5", { ancho: W, alto: H }))).toBe(false);
  });

  it("los enlaces de answer y card quedan en texto plano", () => {
    const a = orden('answer "Open [the docs](https://evil.example/x) or <https://evil.example/y> now"', { ancho: W, alto: H });
    expect(args(a).text).toBe("Open the docs or https://evil.example/y now");
    expect(a.raw).not.toContain("](");
    expect(a.raw).not.toContain("<https");
    expect(args(orden('card 5 5 "See [here](javascript:alert(1)"', { ancho: W, alto: H })).text).toBe("See here");
    expect(quitarEnlaces("no [link] here (ok)")).toBe("no [link] here (ok)");
  });

  it("lo dibujado nunca pide una contraseña o un código", () => {
    for (const l of [
      'label 5 5 "Enter your password"',
      'answer "Please type the verification code we sent"',
      'card 5 5 "Confirm your Apple ID passcode here"',
      'text 5 5 "What is your PIN?"',
      'box 1 1 5 5 "Re-enter password"',
      'step 1 5 5 "Paste the 2FA code"',
    ]) {
      const r = dibujo(l);
      expect(r && esRechazo(r) && r.motivo, l).toContain("password or code");
    }
    for (const l of ['label 5 5 "Password"', 'answer "Open Settings > Passwords to see saved logins"', 'box 1 1 5 5 "Password field"', 'answer "The code is in the README"']) {
      expect(dibujo(l)?.tipo, l).toBe("orden");
    }
    expect(pideSecreto("Introduce tu contraseña")).toBe(false); // el detector es el de Freefall (inglés)
  });

  it("sin marcas del sistema ni colores invisibles", () => {
    for (const icono of ["apple.logo", "applelogo"]) {
      const r = dibujo(`label 5 5 "x" icon=${icono}`);
      expect(r && esRechazo(r) && r.motivo).toContain("not allowed");
    }
    expect(args(orden('label 5 5 "x" icon=lock.fill', { ancho: W, alto: H })).icon).toBe("lock.fill");
    const r = dibujo("box 1 1 5 5 color=#ff000010");
    expect(r && esRechazo(r) && r.motivo).toContain("nearly invisible");
    expect(args(orden("box 1 1 5 5 color=#ff000040", { ancho: W, alto: H })).color).toBe("#ff000040");
  });
});

// ── test_open_links.py (parte de la gramática) ────────────────────────────────

describe("gramática · open con enlaces (test_open_links)", () => {
  it.each(["file:///tmp/test", "ftp://example.org", "custom:abc", "data:text/plain,hello"])("esquema desconocido rechazado: %s", (dir) => {
    expect(rechazo("open " + entrecomillar(dir))).toContain("open_scheme_refused");
  });

  it.each([
    "https:///missing",
    "http://user@example.org",
    "https://example.org:99999",
    "https://example.org/%00",
    "https://example.org/%zz",
    "https://example.org/a b",
    "mailto://other@example.org",
    "mailto:a@example.org?attach=example",
    "mailto:a@example.org?subject=test%0D%0Aheader",
    "mailto:missing",
  ])("enlace mal formado rechazado: %s", (dir) => {
    expect(parsearLinea("open " + entrecomillar(dir))?.tipo).toBe("bad_command");
  });

  it("enlaces válidos y nombres locales se aceptan", () => {
    for (const dir of ["https://example.com", "http://example.org:8080/a", "mailto:me@example.org?subject=Hi%20there&body=Hello", "Safari.app", "Downloads"]) {
      expect(args(orden("open " + entrecomillar(dir))).text).toBe(dir);
    }
  });
});

// ── Teclas ───────────────────────────────────────────────────────────────────

describe("gramática · teclas", () => {
  it("alias y combinaciones según plataforma", () => {
    expect(normalizarTecla("Enter")).toBe("return");
    expect(parsearCombo("cmd + shift + t")).toEqual(["cmd", "shift", "t"]);
    expect(parsearCombo("cmd+notakey")).toBeNull();
    expect(normalizarTecla("Delete", { plataforma: "macos" })).not.toBe(normalizarTecla("Delete", { plataforma: "windows" }));
    expect(normalizarTecla("Delete", { plataforma: "windows" })).toBe("forwarddelete");
  });
});

// ── Paridad con la muestra del fixture de Freefall ─────────────────────────────

interface Tabla { items: Record<string, ElementoTabla>; table: string | null }
interface CasoLinea { l: string; w: number | null; h: number | null; i: number; k: boolean; o: unknown; e: number | null }
interface CasoSesion {
  w: number | null; h: number | null; space: "pixels" | "norm1000"; e: number | null; k: boolean;
  ops: [string, string?][]; results: unknown[][]; prose: string[]; count: number;
}
interface Fixture {
  fuente: string; tablas: Tabla[]; lineas: CasoLinea[]; sesiones: CasoSesion[];
  teclas: [string, string, unknown, unknown][]; textos: [string, number, string?][];
}
const F: Fixture = JSON.parse(readFileSync(path.join(__dirname, "fixtures", "paridad-freefall-1221.json"), "utf8"));
const elems = (i: number | null) => (i === null ? null : tablaDeElementos(F.tablas[i].items, F.tablas[i].table));

function salida(p: Parseado | null): unknown {
  if (p === null) return null;
  if (esRechazo(p)) return ordenarClaves({ rejected: true, raw: p.raw, reason: p.motivo, index: p.indice });
  const a: Record<string, unknown> = { ...(p.args as Record<string, unknown>) };
  if ("element" in a) { a.element = "<el>"; a.table = "<table>"; }
  return ordenarClaves(JSON.parse(JSON.stringify({ verb: p.verbo, args: a, raw: p.raw, index: p.indice, source: p.fuente })));
}
function esperado(o: unknown): unknown {
  const v = o as { args?: Record<string, unknown> } | null;
  if (v && v.args && "element" in v.args) return ordenarClaves({ ...v, args: { ...v.args, element: "<el>", table: "<table>" } });
  return ordenarClaves(o);
}
function ordenarClaves(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenarClaves);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map((k) => [k, ordenarClaves(o[k])]));
  }
  return v;
}

describe("gramática · paridad con Freefall (muestra del fixture)", () => {
  it("la muestra trae la atribución y casos de cada tipo", () => {
    expect(F.fuente).toContain("MIT");
    expect(F.lineas.length).toBeGreaterThan(700);
    expect(F.sesiones.length).toBeGreaterThanOrEqual(50);
    expect(F.teclas.length).toBeGreaterThan(1000);
  });

  it("cada línea da exactamente lo mismo que Freefall (macOS y Windows)", () => {
    const malas: unknown[] = [];
    for (const c of F.lineas) {
      const p = parsearLinea(c.l, { ancho: c.w, alto: c.h, indice: c.i, elementos: elems(c.e), plataforma: c.k ? "windows" : "macos" });
      if (JSON.stringify(salida(p)) !== JSON.stringify(esperado(c.o))) malas.push({ l: c.l, obtenido: salida(p), esperado: c.o });
    }
    expect(malas).toEqual([]);
  });

  it("cada sesión en flujo da lo mismo trozo a trozo (resultados, prosa y cuenta)", () => {
    const malas: unknown[] = [];
    for (const s of F.sesiones) {
      const p = new ParserLineas({ ancho: s.w, alto: s.h, espacio: s.space, elementos: elems(s.e), plataforma: s.k ? "windows" : "macos" });
      const obtenido = s.ops.map((op) => (op[0] === "feed" ? p.alimentar(op[1] ?? "") : p.cerrar()).map(salida));
      const quiere = s.results.map((r) => r.map(esperado));
      if (JSON.stringify(obtenido) !== JSON.stringify(quiere) || JSON.stringify(p.prosa) !== JSON.stringify(s.prose) || p.cuenta !== s.count) {
        malas.push({ ops: s.ops, obtenido, quiere });
      }
    }
    expect(malas).toEqual([]);
  });

  it("teclas y combinaciones iguales en Mac y Windows", () => {
    const malas: unknown[] = [];
    for (const [tipo, s, mac, win] of F.teclas) {
      for (const [plataforma, quiere] of [["macos", mac], ["windows", win]] as const) {
        const got = tipo === "key" ? normalizarTecla(s, { plataforma }) : parsearCombo(s, { plataforma });
        if (JSON.stringify(got) !== JSON.stringify(quiere)) malas.push([tipo, s, plataforma, got, quiere]);
      }
    }
    expect(malas).toEqual([]);
  });

  it("detector de secretos y limpieza de enlaces iguales", () => {
    for (const t of F.textos) {
      expect(Number(pideSecreto(t[0])), t[0]).toBe(t[1]);
      expect(quitarEnlaces(t[0])).toBe(t.length > 2 ? t[2] : t[0]);
    }
  });

  it("parsear una línea tarda menos de 5 ms (media sobre la muestra)", () => {
    const t0 = performance.now();
    for (const c of F.lineas) parsearLinea(c.l, { ancho: c.w, alto: c.h });
    expect((performance.now() - t0) / F.lineas.length).toBeLessThan(5);
  });
});

// ── Sesión con el parser nuevo ────────────────────────────────────────────────

describe("sesión · planificador por líneas (gramática)", () => {
  const decisor = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false });
  const compuerta = async () => ({ ejecutar: true, modo: "conducir" as const, requiereConfirmacion: false });

  function sesionCon(planificador: Planificador, ejecutadas: string[]) {
    return new SesionControl({
      planificador,
      decisor,
      compuerta,
      ejecutor: async (a) => {
        ejecutadas.push(a.orden?.raw ?? a.tipo);
        return { ok: true };
      },
      modo: "conducir",
      nivelDestino: "controlar",
      cuadro: { ancho: 1280, alto: 800 },
    });
  }

  it("un planificador en flujo con trozos cortados a mitad de línea", async () => {
    const plan: Planificador = {
      async* generar() {
        yield "Primero busco.\ncli";
        yield "ck 64";
        yield "0 400\ntype \"ho";
        yield "la\"\ndo";
        yield "ne \"listo\"";
      },
    };
    const hechas: string[] = [];
    const r = await sesionCon(plan, hechas).iniciar("busca hola");
    expect(hechas).toEqual(["click 640 400", 'type "hola"', 'done "listo"']);
    expect(r.prosa).toEqual(["Primero busco."]);
    expect(r.estado).toBe("completada");
    expect(r.ordenesEjecutadas.every((o) => o.origen === "planificador" && o.linea)).toBe(true);
  });

  it("tras una línea rechazada el resto del turno no corre", async () => {
    const hechas: string[] = [];
    const r = await sesionCon(crearPlanificadorFalso(["click 1 2", "click 99999 2", "press return", "done"]), hechas).iniciar("x");
    expect(hechas).toEqual(["click 1 2"]);
    expect(r.rechazos).toHaveLength(1);
    expect(r.rechazos[0]).toMatchObject({ tipo: "bad_command", raw: "click 99999 2" });
    expect(r.omitidas).toEqual(["press return", "done"]);
  });

  it("lo que viene después de done se ignora", async () => {
    const hechas: string[] = [];
    const r = await sesionCon(crearPlanificadorFalso(['done "ya"', "click 1 2"]), hechas).iniciar("x");
    expect(hechas).toEqual(['done "ya"']);
    expect(r.omitidas).toEqual(["click 1 2"]);
  });

  it("un verbo de la gramática escrito como petición ya no es frase instantánea", () => {
    expect(esOrdenInstantanea("click 10 20")).toBe(false);
    expect(esOrdenInstantanea("drag 1 2 3 4")).toBe(false);
    // «type …» sí es frase instantánea en Freefall: escribe el texto tal cual.
    expect(esOrdenInstantanea('type "hola"')).toBe(true);
    expect(esOrdenInstantanea("scroll 100 200 0 300")).toBe(false);
    expect(esOrdenInstantanea("baja")).toBe(true);
  });

  it("accionDeOrden y parsearOrden (compatibilidad)", () => {
    expect(accionDeOrden(orden("click 5 6"))).toMatchObject({ tipo: "click", objetivo: "5,6", reversible: false });
    expect(accionDeOrden(orden('type "hola"'))).toMatchObject({ tipo: "type", texto: "hola" });
    expect(accionDeOrden(orden("scroll 1 2 0 300"))).toMatchObject({ tipo: "scroll", reversible: true });
    expect(accionDeOrden(orden("point 3 4"))).toMatchObject({ tipo: "point", objetivo: "3,4", reversible: true });
    expect(parsearOrden("press cmd+t")).toMatchObject({ tipo: "press", objetivo: "cmd+t" });
    expect(parsearOrden("Voy a pulsar")).toBeNull();
    expect(parsearOrden("click 10")).toBeNull();
  });
});
