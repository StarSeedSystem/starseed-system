/**
 * FGR1221A · Reflejo: órdenes instantáneas en español e inglés (paquete FFS1221-02).
 * Vectores adaptados de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * tests/test_instant.py, test_instant_shortcuts.py, test_instant_browser_only.py y
 * test_open_links.py. Los tiempos de Freefall van en segundos; aquí, en milisegundos.
 */
import { describe, it, expect } from "vitest";
import {
  reconocerFrase,
  planificarReflejo,
  planificarReflejoOLanzar,
  punteroEnCuadro,
  reflejo,
  esNavegador,
  esStarSeed,
  ErrorReflejo,
  type Intencion,
  type OpcionesReflejo,
  type Cuadro,
} from "../instantaneas";
import { DOMINIOS_PRIMER_NIVEL } from "../gramatica-dominios";
import { entrecomillar, parsearLinea, esOrden } from "../gramatica";
import { SesionControl, crearPlanificadorFalso, APP_STARSEED } from "../sesion";
import type { AccionControl } from "../compuerta";

const m = (texto: string, op: OpcionesReflejo = {}) => reconocerFrase(texto, op);
const mac = (texto: string, op: OpcionesReflejo = {}) => reconocerFrase(texto, { plataforma: "macos", ...op });
const plan = (i: Intencion | null, w: number, h: number, p: [number, number] | null = null) => {
  if (!i) throw new Error("sin intención");
  return planificarReflejoOLanzar(i, w, h, p);
};
const ultimo = (t: number, dx: number, dy: number) => ({ ultimoScroll: { t, dx, dy } });

// ── test_instant.py · gramática ─────────────────────────────────────────────

describe("reflejo · frases en inglés (test_instant)", () => {
  it.each([
    ["scroll down", "scroll", { dy: 360 }],
    ["Scroll up 5", "scroll", { dy: -600 }],
    ["scroll down by 2 notches", "scroll", { dy: 240 }],
    ["scroll down a bit", "scroll", { dy: 120 }],
    ["scroll up a lot", "scroll", { dy: -960 }],
    ["please scroll down.", "scroll", { dy: 360 }],
    ["Scroll down a full page", "scroll", { paginas: 1, dy: 0 }],
    ["scroll down a page", "scroll", { paginas: 1 }],
    ["scroll up one whole screen", "scroll", { paginas: -1 }],
    ["scroll down 2 pages", "scroll", { paginas: 2 }],
    ["scroll down three pages", "scroll", { paginas: 3 }],
    ["scroll up half a page", "scroll", { paginas: -0.5 }],
    ["page down", "scroll", { paginas: 1 }],
    ["Page up.", "scroll", { paginas: -1 }],
    ["Another page, please", "scroll", { paginas: 1 }],
    ["one more page", "scroll", { paginas: 1 }],
    ["next tab", "press", { teclas: ["control", "tab"] }],
    ["go to the previous tab", "press", { teclas: ["control", "shift", "tab"] }],
    ["zoom in", "press", { teclas: ["cmd", "="] }],
    ["zoom out", "press", { teclas: ["cmd", "-"] }],
    ["press cmd+t", "press", { teclas: ["cmd", "t"] }],
    ["press\tcmd+t", "press", { teclas: ["cmd", "t"] }],
    ["press\u00a0cmd+t", "press", { teclas: ["cmd", "t"] }],
    ["press command shift t", "press", { teclas: ["cmd", "shift", "t"] }],
    ["press return", "press", { teclas: ["return"] }],
    ["click", "click", { cuenta: 1, boton: "left" }],
    ["double click", "click", { cuenta: 2 }],
    ["double\tclick", "click", { cuenta: 2 }],
    ["right-click here", "click", { boton: "right" }],
    ["right\u00a0click", "click", { boton: "right" }],
    ["double  click", "click", { cuenta: 2 }],
    ["right  click", "click", { boton: "right" }],
    ["double\u00a0\u00a0click", "click", { cuenta: 2 }],
    ["right \t click", "click", { boton: "right" }],
    ["double \u00a0 click", "click", { cuenta: 2 }],
    ["right\u2003click", "click", { boton: "right" }],
    ["type hello world", "type", { texto: "hello world" }],
    ['type "see you at 5, ok"', "type", { texto: "see you at 5, ok" }],
    ["type\thello", "type", { texto: "hello" }],
    ["type\u00a0hello", "type", { texto: "hello" }],
    ["open Safari", "open", { texto: "Safari" }],
    ["open\tSafari", "open", { texto: "Safari" }],
    ["open\u00a0Safari", "open", { texto: "Safari" }],
    ["open the Downloads folder", "open", { texto: "Downloads" }],
    ["open System Settings", "open", { texto: "System Settings" }],
    ["open ~/Projects", "open", { texto: "~/Projects" }],
  ] as const)("%j → %s", (texto, tipo, extra) => {
    const i = mac(texto);
    expect(i?.tipo).toBe(tipo);
    expect(i).toMatchObject(extra);
  });

  it.each([
    "find the cheapest flight to Lisbon",
    "open settings and turn on dark mode",
    "open the file in Preview",
    "type a reply to Anna",
    "type thanks, see you then",
    "press the blue button",
    "scroll down and click buy",
    "scroll down 500",
    "click the Send button",
    "again",
    "a little more",
    "",
    "   ",
    "type",
    "open",
  ])("todo lo demás va al modelo: %j", (texto) => {
    expect(m(texto)).toBeNull();
  });

  it.each([[" \t\u00a0"], [" ".repeat(600)]])("solo se quitan los separadores de las palabras finales (%#)", (hueco) => {
    expect(m(`open my Rain  Notes${hueco}APP,${hueco}Please.!`)).toEqual({ tipo: "open", texto: "Rain  Notes" });
    expect(m(`open the Downloads${hueco}folder${hueco}application`)).toEqual({ tipo: "open", texto: "Downloads" });
    expect(m(`press the ctrl+t${hueco}keys${hueco}please`)).toEqual({ tipo: "press", teclas: ["control", "t"] });
    expect(m(`type "hello  there"${hueco}please`)).toEqual({ tipo: "type", texto: "hello  there" });
    expect(m(`scroll down,,${hueco}please!`)).toBeNull();
  });

  it("peticiones con relleno largo coinciden o caen pronto", () => {
    const hueco = " ".repeat(1900);
    const tiempos: number[] = [];
    for (let n = 0; n < 3; n++) {
      const t0 = performance.now();
      expect(m(`type "A${hueco}B"`)).toEqual({ tipo: "type", texto: `A${hueco}B` });
      expect(m(`press ctrl${hueco}t`)).toEqual({ tipo: "press", teclas: ["control", "t"] });
      expect(m(`open Downloads${hueco}folder`)).toEqual({ tipo: "open", texto: "Downloads" });
      expect(m(`open Notes${hueco}and type hello`)).toBeNull();
      expect(m(`scroll down,${hueco}please continue`)).toBeNull();
      tiempos.push(performance.now() - t0);
    }
    expect(Math.min(...tiempos)).toBeLessThan(50);
  });

  it("«again» y «a little more» solo dentro de 15 s de un scroll", () => {
    const u = ultimo(100_000, 0, 360);
    const otra = m("again", { ...u, ahora: 114_900 });
    expect(otra).toMatchObject({ tipo: "repeat", escala: 1 });
    const mas = m("a little more", { ...u, ahora: 101_000 });
    expect(mas).toMatchObject({ tipo: "repeat", escala: 0.5 });
    expect(plan(mas, 200, 100)).toEqual(["scroll 100 50 0 180"]);
    expect(plan(otra, 200, 100)).toEqual(["scroll 100 50 0 360"]);
    expect(m("again", { ...u, ahora: 115_100 })).toBeNull();
    expect(m("keep going", { ...ultimo(0, 0, -120), ahora: 3_000 })).toMatchObject({ dy: -120 });
    expect(plan(m("a bit more", { ...ultimo(0, 0, -40), ahora: 1_000 }), 10, 10)).toEqual(["scroll 5 5 0 -40"]);
  });

  it("una página es el 85 % del alto y «another page» la repite", () => {
    expect(plan(m("Scroll down a full page"), 1280, 800)).toEqual(["scroll 640 400 0 680"]);
    expect(plan(m("scroll up 2 pages"), 1280, 800)).toEqual(["scroll 640 400 0 -1360"]);
    expect(plan(m("scroll down half a page"), 1280, 800, [10, 20])).toEqual(["scroll 10 20 0 340"]);
    const arriba = m("Another page, please", { ...ultimo(100_000, 0, -680), ahora: 105_000 });
    expect(arriba?.tipo).toBe("repeat");
    expect(plan(arriba, 1280, 800)).toEqual(["scroll 640 400 0 -680"]);
    const tarde = m("another page", { ...ultimo(100_000, 0, -680), ahora: 130_000 });
    expect(tarde).toMatchObject({ tipo: "scroll", paginas: 1 });
    expect(m("another one", { ...ultimo(100_000, 0, 680), ahora: 101_000 })?.tipo).toBe("repeat");
    for (const t of ["another", "another one", "scroll down 40 pages", "scroll down a page and click the link", "go to the next page of results", "another tab"]) {
      expect(m(t), t).toBeNull();
    }
  });

  it("las líneas del plan se leen con la gramática", () => {
    const lineas: string[] = [];
    for (const t of ["scroll down", "next tab", "zoom in", "press cmd+t", "type hi", "open Safari"]) lineas.push(...plan(mac(t), 640, 400));
    expect(lineas).toEqual(["scroll 320 200 0 360", "press control+tab", "press cmd+=", "press cmd+t", 'type "hi"', 'open "Safari"']);
    for (const l of lineas) expect(parsearLinea(l, { ancho: 640, alto: 400 })?.tipo).toBe("orden");
    const clic = m("click");
    expect(plan(clic, 640, 400, [10, 20])).toEqual(["click 10 20"]);
    expect(plan(m("right click"), 640, 400, [10, 20])).toEqual(["click 10 20 right"]);
    expect(plan(m("double click"), 640, 400, [10, 20])).toEqual(["double 10 20"]);
    expect(() => plan(clic, 640, 400, null)).toThrow(ErrorReflejo);
    expect(() => plan(clic, 640, 400, [700, 20])).toThrow(ErrorReflejo);
    // Sin lanzar: el error llega tipado.
    expect(clic && planificarReflejo(clic, 640, 400, null).tipo).toBe("error");
    expect(plan(m("scroll up"), 640, 400, [5, 6])).toEqual(["scroll 5 6 0 -360"]);
  });

  it("open es una orden de la gramática y open vacío se rechaza", () => {
    const o = parsearLinea('open "Safari"');
    expect(o && esOrden(o) && o.verbo).toBe("open");
    expect(parsearLinea('open ""')?.tipo).toBe("bad_command");
  });

  it("el puntero se traduce por la región o la pantalla", () => {
    const pantallas = { "7": { origen: [100, 50] as [number, number], anchoPt: 64, altoPt: 48 } };
    const cuadro: Cuadro = { ancho: 128, alto: 96, pantalla: 7 };
    expect(punteroEnCuadro(110, 60, cuadro, pantallas)).toEqual([20, 20]);
    expect(punteroEnCuadro(99, 60, cuadro, pantallas)).toBeNull();
    expect(punteroEnCuadro(110, 60, cuadro, {})).toBeNull();
    const conRegion: Cuadro = { ...cuadro, region: [0, 0, 256, 192] };
    expect(punteroEnCuadro(128, 96, conRegion, pantallas)).toEqual([64, 48]);
    expect(punteroEnCuadro(Number.NaN, 1, conRegion, pantallas)).toBeNull();
  });
});

// ── test_instant_shortcuts.py ───────────────────────────────────────────────

const MAC: Record<string, string[]> = {
  find: ["cmd", "f"], back: ["cmd", "["], forward: ["cmd", "]"], reload: ["cmd", "r"], new_tab: ["cmd", "t"], undo: ["cmd", "z"],
};
const OTRO: Record<string, string[]> = {
  find: ["control", "f"], back: ["alt", "left"], forward: ["alt", "right"], reload: ["control", "r"], new_tab: ["control", "t"], undo: ["control", "z"],
};

describe("reflejo · atajos locales (test_instant_shortcuts)", () => {
  it.each([
    ["Open the find bar.", "find"],
    ["find", "find"],
    ["Find on this page", "find"],
    ["search this page", "find"],
    ["show find", "find"],
    ["Abre la barra de búsqueda", "find"],
    ["abre la barra de busqueda", "find"],
    ["buscar en esta página", "find"],
    ["Go back", "back"],
    ["back", "back"],
    ["Atrás", "back"],
    ["atras", "back"],
    ["volver atrás", "back"],
    ["go forward", "forward"],
    ["adelante", "forward"],
    ["Reload the page", "reload"],
    ["refresh", "reload"],
    ["Recarga la página", "reload"],
    ["actualizar", "reload"],
    ["New tab", "new_tab"],
    ["open a new tab", "new_tab"],
    ["Nueva pestaña", "new_tab"],
    ["abre una nueva pestana", "new_tab"],
    ["undo", "undo"],
    ["Undo that, please", "undo"],
    ["Deshacer", "undo"],
    ["¡Deshaz eso!", null],
  ] as const)("%j → una combinación por plataforma", (texto, nombre) => {
    const enMac = m(texto, { plataforma: "macos", app: "Safari" });
    const enWin = m(texto, { plataforma: "windows", app: "chrome.exe" });
    if (nombre === null) {
      expect(enMac).toBeNull();
      expect(enWin).toBeNull();
      return;
    }
    expect(enMac).toEqual({ tipo: "press", teclas: MAC[nombre] });
    expect(enWin).toEqual({ tipo: "press", teclas: OTRO[nombre] });
    expect(m(texto, { plataforma: "linux", app: "Firefox" })).toEqual({ tipo: "press", teclas: OTRO[nombre] });
  });

  it.each([
    "find Jev on this page",
    "find the cheapest flight to Lisbon",
    "go back to the inbox",
    "go back and close it",
    "undo the last three edits",
    "forward",
    "forward this to Anna",
    "reload the app",
    "new tab with gmail",
    '"undo"',
    "search 'this page'",
    "“go back”",
    "¿Puedes volver atrás?",
    "busca Jev en esta página",
  ])("ambiguo, entre comillas o más largo → modelo: %j", (texto) => {
    expect(m(texto, { plataforma: "macos", app: "Safari" })).toBeNull();
  });

  it("cada atajo es una sola línea press", () => {
    for (const plataforma of ["macos", "windows"] as const) {
      for (const t of ["find", "go back", "go forward", "reload", "new tab", "undo"]) {
        const l = plan(m(t, { plataforma, app: "Google Chrome" }), 640, 400);
        expect(l).toHaveLength(1);
        expect(l[0].startsWith("press ")).toBe(true);
        expect(parsearLinea(l[0], { ancho: 640, alto: 400, plataforma })?.tipo).toBe("orden");
      }
    }
  });

  it.each([["Atrás", "back"], ["Nueva pestaña", "new_tab"], ["buscar en esta página", "find"], ["Recarga la página", "reload"]])(
    "la forma NFD también coincide: %s",
    (texto, nombre) => {
      const nfd = texto.normalize("NFD");
      expect(nfd).not.toBe(texto);
      expect(m(nfd, { plataforma: "macos", app: "Safari" })).toEqual({ tipo: "press", teclas: MAC[nombre] });
    },
  );

  it.each(["\u2126", "R = 4.7 k\u2126", "atra\u0301s"])("el texto que se escribe no se normaliza: %j", (cuerpo) => {
    expect(cuerpo.normalize("NFC")).not.toBe(cuerpo);
    for (const t of [`type ${cuerpo}`, `type "${cuerpo}"`]) {
      expect(m(t, { plataforma: "macos", app: "Safari" })).toEqual({ tipo: "type", texto: cuerpo });
    }
  });
});

// ── test_instant_browser_only.py ────────────────────────────────────────────

describe("reflejo · atajos de navegador solo en un navegador (test_instant_browser_only)", () => {
  const FRASES = ["Open the find bar.", "find", "go back", "go forward", "reload", "refresh", "new tab", "atrás"];
  const NO_NAVEGADORES = [
    "Tor", "Tor Browser Launcher", "Mullvad", "Mullvad VPN", "Xcode", "Mail", "Visual Studio Code", "Code", "Cursor",
    "Sublime Text", "code.exe", "Outlook", "Finder", "Arcade", "", null,
  ];
  const NAVEGADORES = [
    "Tor Browser", "Mullvad Browser", "mullvad browser.exe", "LibreWolf", "Floorp", "Waterfox", "Safari",
    "Safari Technology Preview", "Google Chrome", "Google Chrome Canary", "chrome.exe", "Chromium", "Firefox",
    "Firefox Developer Edition", "firefox", "Microsoft Edge", "msedge.exe", "Arc", "Brave Browser", "Opera", "Vivaldi", "Orion", "Zen",
  ];

  it("fuera de un navegador van al modelo", () => {
    for (const app of NO_NAVEGADORES) {
      for (const plataforma of ["macos", "windows", "linux"] as const) {
        for (const t of FRASES) expect(m(t, { plataforma, app }), `${app} ${t}`).toBeNull();
      }
    }
  });

  it("en un navegador corren al momento", () => {
    for (const app of NAVEGADORES) {
      expect(esNavegador(app), app).toBe(true);
      expect(m("reload", { plataforma: "macos", app })).toEqual({ tipo: "press", teclas: ["cmd", "r"] });
      expect(m("go back", { plataforma: "windows", app })).toEqual({ tipo: "press", teclas: ["alt", "left"] });
    }
  });

  it("deshacer es global", () => {
    for (const app of ["Xcode", "Mail", "Visual Studio Code", null]) {
      expect(m("undo", { plataforma: "macos", app })).toEqual({ tipo: "press", teclas: ["cmd", "z"] });
      expect(m("deshacer", { plataforma: "windows", app })).toEqual({ tipo: "press", teclas: ["control", "z"] });
    }
  });

  it("«open the find bar» no abre una app llamada así", () => {
    for (const app of ["Xcode", null]) expect(m("open the find bar", { plataforma: "macos", app })).toBeNull();
  });
});

// ── StarSeed: el historial universal del dock ───────────────────────────────

describe("reflejo · dentro de StarSeed OS (dock)", () => {
  it("atrás, adelante, deshacer y rehacer usan las funciones básicas del dock", () => {
    const op = { app: APP_STARSEED };
    expect(esStarSeed(APP_STARSEED)).toBe(true);
    expect(m("atrás", op)).toEqual({ tipo: "dock", accion: "atras" });
    expect(m("vuelve", op)).toEqual({ tipo: "dock", accion: "atras" });
    expect(m("go back", op)).toEqual({ tipo: "dock", accion: "atras" });
    expect(m("adelante", op)).toEqual({ tipo: "dock", accion: "adelante" });
    expect(m("deshacer", op)).toEqual({ tipo: "dock", accion: "deshacer" });
    expect(m("undo", op)).toEqual({ tipo: "dock", accion: "deshacer" });
    expect(m("rehacer", op)).toEqual({ tipo: "dock", accion: "rehacer" });
    expect(m("redo", op)).toEqual({ tipo: "dock", accion: "rehacer" });
    // Fuera de StarSeed «rehacer» no es instantáneo (Freefall no lo tiene).
    expect(m("rehacer", { app: "Safari" })).toBeNull();
    // Recargar o buscar dentro de StarSeed no son del dock: van al planificador.
    expect(m("reload", op)).toBeNull();
    expect(planificarReflejo({ tipo: "dock", accion: "atras" }, 0, 0)).toEqual({ tipo: "dock", accion: "atras" });
  });
});

// ── Frases en español (≥ 30) ────────────────────────────────────────────────

describe("reflejo · frases en español", () => {
  const W = 1280;
  const H = 800;
  const casos: [string, string[], OpcionesReflejo?][] = [
    ["baja", ["scroll 640 400 0 360"]],
    ["Baja.", ["scroll 640 400 0 360"]],
    ["baja un poco", ["scroll 640 400 0 120"]],
    ["baja mucho", ["scroll 640 400 0 960"]],
    ["baja 5", ["scroll 640 400 0 600"]],
    ["sube", ["scroll 640 400 0 -360"]],
    ["sube un poco", ["scroll 640 400 0 -120"]],
    ["más abajo", ["scroll 640 400 0 360"]],
    ["sigue bajando", ["scroll 640 400 0 360"]],
    ["desplázate hacia abajo", ["scroll 640 400 0 360"]],
    ["por favor, baja", ["scroll 640 400 0 360"]],
    ["oye Astraura, sube", ["scroll 640 400 0 -360"]],
    ["baja una página", ["scroll 640 400 0 680"]],
    ["sube media página", ["scroll 640 400 0 -340"]],
    ["baja dos pantallas", ["scroll 640 400 0 1360"]],
    ["página abajo", ["scroll 640 400 0 680"]],
    ["otra página", ["scroll 640 400 0 680"]],
    ["siguiente pestaña", ["press control+tab"]],
    ["pestaña anterior", ["press control+shift+tab"]],
    ["acerca", ["press cmd+="], { plataforma: "macos" }],
    ["aleja", ["press control+-"], { plataforma: "windows" }],
    ["pulsa cmd+t", ["press cmd+t"]],
    ["pulsa control más t", ["press control+t"]],
    ["presiona intro", ["press return"]],
    ["escribe hola mundo", ['type "hola mundo"']],
    ["escribe «nos vemos a las 5»", ['type "nos vemos a las 5"']],
    ["teclea buenos días", ['type "buenos días"']],
    ["abre Documentos", ['open "Documentos"']],
    ["abre la carpeta Descargas", ['open "Descargas"']],
    ["abre example punto com", ['open "https://example.com"']],
    ["abre starseed punto mx", ['open "https://starseed.mx"']],
    ["abre example.com", ['open "https://example.com"']],
    ["vuelve", ["press cmd+["], { plataforma: "macos", app: "Safari" }],
    ["regresa", ["press alt+left"], { plataforma: "windows", app: "Firefox" }],
    ["refresca", ["press cmd+r"], { plataforma: "macos", app: "Safari" }],
    ["pestaña nueva", ["press control+t"], { plataforma: "linux", app: "Chromium" }],
    ["por favor, deshacer", ["press cmd+z"], { plataforma: "macos" }],
  ];

  it.each(casos)("%j", (texto, lineas, op) => {
    const i = m(texto, op ?? { plataforma: "macos" });
    expect(i, texto).not.toBeNull();
    expect(plan(i, W, H)).toEqual(lineas);
  });

  it("clics con el puntero", () => {
    expect(plan(m("clic"), W, H, [10, 20])).toEqual(["click 10 20"]);
    expect(plan(m("haz clic"), W, H, [10, 20])).toEqual(["click 10 20"]);
    expect(plan(m("doble clic"), W, H, [10, 20])).toEqual(["double 10 20"]);
    expect(plan(m("clic derecho"), W, H, [10, 20])).toEqual(["click 10 20 right"]);
    const sin = m("clic");
    const r = sin && planificarReflejo(sin, W, H, null);
    expect(r && r.tipo === "error" && r.motivo).toContain("puntero");
  });

  it("«otra vez», «de nuevo», «más» y «un poco más» repiten el último scroll", () => {
    const op = { ...ultimo(10_000, 0, 360), ahora: 12_000 };
    expect(m("otra vez", op)).toMatchObject({ tipo: "repeat", escala: 1 });
    expect(m("de nuevo", op)).toMatchObject({ tipo: "repeat", escala: 1 });
    expect(m("más", op)).toMatchObject({ tipo: "repeat" });
    expect(plan(m("un poco más", op), 200, 100)).toEqual(["scroll 100 50 0 180"]);
    expect(m("otra vez", { ...ultimo(10_000, 0, 360), ahora: 26_000 })).toBeNull();
    expect(m("otra vez")).toBeNull();
  });

  it.each([
    "abre el archivo y mándalo a Ana",
    "escribe una respuesta a Ana",
    "busca vuelos baratos a Lisboa",
    "baja y pulsa comprar",
    "pulsa el botón azul",
    "abre la configuración y activa el modo oscuro",
    "haz clic en enviar",
    "¿puedes volver atrás?",
    "abre",
    "escribe",
  ])("parece una tarea → planificador: %j", (texto) => {
    expect(m(texto, { plataforma: "macos", app: "Safari" })).toBeNull();
  });
});

// ── test_open_links.py (reflejo) ────────────────────────────────────────────

describe("reflejo · enlaces (test_open_links)", () => {
  it.each([
    ["open example.com", "https://example.com"],
    ["Open Amazon.com.", "https://Amazon.com"],
    ["please open example.org:8443.", "https://example.org:8443"],
    ["Open github.com/trending", "https://github.com/trending"],
    ['please open "example.com/path?q=one&sort=two#top"', "https://example.com/path?q=one&sort=two#top"],
    ["open http://example.org:8080/a", "http://example.org:8080/a"],
    ["open https://example.org/a!", "https://example.org/a!"],
    ["open HTTPS://example.org", "HTTPS://example.org"],
    ["open example.org:8443/path", "https://example.org:8443/path"],
    ["open mailto:me@example.org?subject=Hi%20there&body=Hello", "mailto:me@example.org?subject=Hi%20there&body=Hello"],
  ])("%j → una sola línea open", (texto, dir) => {
    const lineas = plan(m(texto), 640, 400);
    expect(lineas).toEqual(["open " + entrecomillar(dir)]);
    const o = parsearLinea(lineas[0]);
    expect(o && esOrden(o) && (o.args as { text: string }).text).toBe(dir);
  });

  it.each(["file:///tmp/test", "ftp://example.org", "custom:abc", "data:text/plain,hello"])("esquema desconocido nunca cae al modelo: %s", (dir) => {
    expect(() => plan(m("open " + dir), 640, 400)).toThrow(/open_scheme_refused/);
  });

  it("apps, carpetas y tareas largas conservan su sentido", () => {
    for (const n of ["Safari.app", "com.apple.Safari", "README.md", "Downloads", "~/example.com", "/tmp/example.org"]) {
      expect(m("open " + n)).toEqual({ tipo: "open", texto: n });
    }
    expect(m("open example.com and find the docs")).toBeNull();
  });

  it("el punto final dictado solo deja un dominio desnudo", () => {
    expect(m('open "example.com."')).toBeNull();
    expect(m("open example.com/path.")).toMatchObject({ texto: "https://example.com/path." });
    expect(m("open Safari.app.")).toMatchObject({ texto: "Safari.app" });
    expect(m("open Notes.")).toMatchObject({ texto: "Notes" });
    expect(m("Open Notes.")).toMatchObject({ texto: "Notes" });
    expect(m("open Notes.app.")).toMatchObject({ texto: "Notes.app" });
    expect(m("open com.apple.Notes.")).toMatchObject({ texto: "com.apple.Notes" });
    expect(m("open Amazon.com.")).toMatchObject({ texto: "https://Amazon.com" });
    expect(m("open news.bbc.co.uk.")).toMatchObject({ texto: "https://news.bbc.co.uk" });
    const texto = (t: string) => {
      const i = m(t);
      return i && i.tipo === "open" ? i.texto : "";
    };
    expect(texto("open Amazon.com..").startsWith("https://")).toBe(false);
    expect(texto("open example.com!").startsWith("https://")).toBe(false);
    for (const n of ["budget.csv", "notes.notatld", "photo.heic"]) {
      expect(texto(`open ${n}.`)).toBe(n);
      expect(texto(`open ${n}`)).toBe(n);
    }
    expect(texto("open http://example.com.")).toBe("http://example.com.");
  });

  it("la lista de dominios es la zona raíz de IANA", () => {
    for (const t of ["com", "org", "io", "uk", "de", "dev", "app", "mx", "es"]) expect(DOMINIOS_PRIMER_NIVEL.has(t)).toBe(true);
    for (const t of ["csv", "notatld", "heic", "local", "localhost"]) expect(DOMINIOS_PRIMER_NIVEL.has(t)).toBe(false);
    for (const t of DOMINIOS_PRIMER_NIVEL) expect(/^[a-z]+$/.test(t)).toBe(true);
    expect(DOMINIOS_PRIMER_NIVEL.size).toBeGreaterThan(1000);
  });
});

// ── Tiempo: < 5 ms por frase ────────────────────────────────────────────────

describe("reflejo · tiempo", () => {
  const FRASES = [
    "scroll down", "Scroll up 5", "page down", "next tab", "zoom in", "press cmd+t", "click", "double click", "type hello world",
    "open Safari", "open example.com", "find", "go back", "undo", "Another page, please", "scroll down a full page",
    "find the cheapest flight to Lisbon", "open settings and turn on dark mode",
    "baja", "sube un poco", "baja una página", "siguiente pestaña", "acerca", "pulsa control más t", "clic derecho",
    "escribe hola mundo", "abre Documentos", "abre example punto com", "atrás", "deshacer", "otra vez",
    "abre el archivo y mándalo a Ana", "busca vuelos baratos a Lisboa",
  ];

  it("cada frase se reconoce o se descarta en menos de 5 ms", () => {
    // Calentamiento (compilación de las expresiones regulares). Después, para cada frase, la mejor de cinco
    // medidas: una pausa del recolector o una máquina cargada no cuenta como lentitud del reflejo.
    for (const f of FRASES) m(f, { app: "Safari" });
    let peor = 0;
    for (const f of FRASES) {
      let mejor = Infinity;
      for (let n = 0; n < 5; n++) {
        mejor = Math.min(mejor, reflejo(f, { app: "Safari", ...ultimo(0, 0, 360), ahora: 1_000 }).ms);
      }
      peor = Math.max(peor, mejor);
    }
    expect(peor).toBeLessThan(5);
  });
});

// ── Sesión: el reflejo dentro de SesionControl ──────────────────────────────

describe("sesión · reflejo", () => {
  const decisor = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false });
  const compuerta = async () => ({ ejecutar: true, modo: "conducir" as const, requiereConfirmacion: false });

  function sesion(extra: Partial<ConstructorParameters<typeof SesionControl>[0]> = {}) {
    const ejecutadas: AccionControl[] = [];
    let llamadasPlan = 0;
    const s = new SesionControl({
      planificador: {
        async* generar() {
          llamadasPlan += 1;
          yield "done";
        },
      },
      decisor,
      compuerta,
      ejecutor: async (a) => {
        ejecutadas.push(a);
        return { ok: true };
      },
      modo: "conducir",
      nivelDestino: "controlar",
      cuadro: { ancho: 1280, alto: 800, puntero: null },
      ...extra,
    });
    return { s, ejecutadas, plan: () => llamadasPlan };
  }

  it("«baja» corre sin planificador y queda registrado como reflejo", async () => {
    const { s, ejecutadas, plan: llamadas } = sesion();
    const r = await s.iniciar("baja");
    expect(llamadas()).toBe(0);
    expect(ejecutadas.map((a) => a.orden?.raw)).toEqual(["scroll 640 400 0 360"]);
    expect(r.ordenesEjecutadas[0].origen).toBe("reflejo");
    expect(r.reflejo?.intencion).toMatchObject({ tipo: "scroll" });
    expect(r.estado).toBe("completada");
  });

  it("«otra vez» repite el scroll que acaba de correr la misma sesión", async () => {
    let reloj = 1_000;
    const { s, ejecutadas, plan: llamadas } = sesion({ reloj: () => reloj });
    await s.iniciar("sube");
    reloj = 5_000;
    await s.iniciar("otra vez");
    expect(ejecutadas.map((a) => a.orden?.raw)).toEqual(["scroll 640 400 0 -360", "scroll 640 400 0 -360"]);
    expect(llamadas()).toBe(0);
    // Pasados 15 s desde el último scroll, «otra vez» ya no es instantáneo: va al planificador.
    reloj = 30_000;
    const r = await s.iniciar("otra vez");
    expect(r.reflejo?.intencion).toBeNull();
    expect(llamadas()).toBe(1);
  });

  it("«atrás» dentro de StarSeed va al historial del dock", async () => {
    const dock: string[] = [];
    const { s, ejecutadas } = sesion({
      app: APP_STARSEED,
      funcionesDock: async (accion) => {
        dock.push(accion);
        return { ok: true };
      },
    });
    const r = await s.iniciar("atrás");
    expect(dock).toEqual(["atras"]);
    expect(ejecutadas).toEqual([]);
    expect(r.ordenesEjecutadas[0]).toMatchObject({ ejecutada: true, origen: "reflejo", accion: { tipo: "dock", objetivo: "atras" } });
  });

  it("sin cuadro un scroll instantáneo se detiene con motivo, sin lanzar", async () => {
    const { s, ejecutadas } = sesion({ cuadro: undefined });
    const r = await s.iniciar("baja");
    expect(r.estado).toBe("detenida");
    expect(r.motivoDetencion).toContain("cuadro");
    expect(ejecutadas).toEqual([]);
  });

  it("una frase que parece tarea pasa al planificador", async () => {
    const { s, plan: llamadas } = sesion();
    const r = await s.iniciar("abre el archivo y mándalo a Ana");
    expect(llamadas()).toBe(1);
    expect(r.reflejo?.intencion).toBeNull();
  });

  it("crearPlanificadorFalso sigue entregando líneas tal cual", async () => {
    const lineas: string[] = [];
    for await (const l of crearPlanificadorFalso(["click 1 2", "done"]).generar("x")) lineas.push(l);
    expect(lineas).toEqual(["click 1 2", "done"]);
  });
});
