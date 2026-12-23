import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardWidget } from "@/components/dashboard/dashboard-types";
import { importDesignFile, serializeDesignFile } from "@/lib/design/design-files";
import { empaquetarPiezas, instalarPiezas, registrarPieza } from "../piezas-tema";
import { PRESETS_INICIO, presetPorId } from "../presets-inicio";
import { capturarTema, esTemaCompleto, resumenTema, sanearInicio, sanearTema, temaAArchivo, VERSION_TEMA } from "../tema-completo";
import { borrarTema, CLAVE_TEMAS, crearIdTema, guardarTema, leerTemas } from "../temas-almacen";
import { revisarArchivoTema } from "../temas-archivo";

const neon = presetPorId("neon")!;
const o = { id: "tema-x-1", creado: "2026-12-22T00:00:00.000Z" };
const crudo = (cambios: Record<string, unknown> = {}) => ({ v: VERSION_TEMA, ...structuredClone(neon), ...cambios });
const conFondo = (background: Record<string, unknown>) => crudo({ config: { ...neon.config, background: { ...neon.config.background, ...background } } });

describe("archivo de tema completo", () => {
  it.each(PRESETS_INICIO.map((p) => [p.id, p] as const))("%s sale a un archivo y vuelve igual", async (_id, p) => {
    const file = await importDesignFile(serializeDesignFile(temaAArchivo(p)));
    expect(esTemaCompleto(file)).toBe(true);
    const r = await revisarArchivoTema(file!);
    expect(r?.avisos).toEqual([]);
    expect(r?.tema).toMatchObject({ config: p.config, estilos: p.estilos, cursor: p.cursor, inicio: p.inicio, iconos: p.iconos, tema: p.tema, nombre: p.nombre });
  });

  it("no acepta otra cosa", async () => {
    expect(sanearTema({ config: {} }, o)).toBeNull();
    expect(sanearTema(null, o)).toBeNull();
    expect(await revisarArchivoTema({ ...temaAArchivo(neon), payload: { tokens: { vars: {} } } })).toBeNull();
  });

  it("un fondo que carga algo de fuera se cambia y se avisa", () => {
    for (const background of [
      { type: "image", value: "https://rastreador.example/p.png" }, { type: "image", value: "//rastreador.example/p.png" },
      { type: "gradient", value: "url(https://rastreador.example/p.png)" }, { type: "spline", value: "https://otro.example/escena" },
    ]) {
      const r = sanearTema(conFondo(background), o)!;
      expect(r.tema.config.background).toMatchObject({ type: "living", value: "" });
      expect(r.avisos).toHaveLength(1);
      expect(JSON.stringify(r.tema)).not.toContain("example");
    }
    expect(sanearTema(conFondo({ type: "image", value: "/fondos/a.webp" }), o)!.avisos).toEqual([]);
  });

  it("las capas con cámara se quitan al revisar el archivo", async () => {
    const file = temaAArchivo(neon);
    file.payload.temaCompleto = conFondo({ layers: [{ id: "c", kind: "shader", visible: true, opacity: 1, blend: "normal", preset: { components: [{ type: "WebcamTexture", props: {} }] } }] });
    const r = await revisarArchivoTema(file);
    expect(r?.tema.config.background.layers).toEqual([]);
    expect(r?.avisos.join()).toContain("revisión de seguridad");
  });

  it("valores fuera de margen, claves extrañas y cursores ajenos no entran", () => {
    const r = sanearTema(crudo({
      nombre: "x".repeat(500), html: "<script>", cursor: { cursor: "propio-abc", click: "explota", aura: "red" },
      config: { ...neon.config, styling: { radius: 999, extra: 1 }, typography: { fontFamily: "a;} body{display:none", scale: 9 } },
    }), o)!;
    expect(r.tema.nombre).toHaveLength(60);
    expect(r.tema.cursor).toEqual({ cursor: "starseed-ojo", click: "parpadeo" });
    expect(r.tema.config.styling.radius).toBe(2);
    expect(r.tema.config.typography).toEqual({ fontFamily: "Inter", scale: 1.2 });
    expect(JSON.stringify(r.tema)).not.toMatch(/extra|script/);
    expect(r.avisos.join()).toContain("cursor propio");
  });

  it("los widgets desconocidos se descartan y los que se pisan bajan", () => {
    const avisos: string[] = [];
    const w = sanearInicio([{ type: "CLOCK_DATE", x: 0, y: 0, w: 6, h: 4 }, { type: "WELLNESS", x: 2, y: 1, w: 6, h: 4 }, { type: "constructor", x: 0, y: 0 }], avisos);
    expect(w.map((x) => [x.type, x.y])).toEqual([["CLOCK_DATE", 0], ["WELLNESS", 4]]);
    expect(avisos).toHaveLength(1);
  });
});

describe("temas propios", () => {
  let datos: Map<string, string>;
  beforeEach(() => {
    datos = new Map();
    const localStorage = { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => { datos.set(k, v); } };
    vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  const widget = { id: "w", dashboard_id: "d", widget_type: "QUICK_NOTES", layout: { x: 0, y: 0, w: 4, h: 4 }, settings: { texto: "mi secreto" }, created_at: "" } as DashboardWidget;
  const capturar = (nombre: string) => capturarTema(
    { config: neon.config, tema: "dark", estilos: { ...neon.estilos, preset: "neon" }, iconos: null, cursor: neon.cursor, widgets: [widget] },
    { id: crearIdTema(nombre), nombre, creado: o.creado },
  );

  it("guardar el aspecto de ahora no se lleva lo escrito en los widgets ni el preset de origen", () => {
    const t = capturar("Mi Ámbar");
    expect(t.id).toMatch(/^tema-mi-ambar-/);
    expect(JSON.stringify(t)).not.toContain("secreto");
    expect(t.inicio.map((w) => w.type)).toEqual(["QUICK_NOTES"]);
    expect(t.estilos.preset).toBeUndefined();
    expect(resumenTema(t)).toContain("Iconos de siempre");
  });

  it("se guarda, se lee saneado, se actualiza y se borra", () => {
    const t = capturar("Uno");
    expect(guardarTema(t)).toEqual({ ok: true });
    expect(leerTemas()).toEqual([{ ...t, iconos: { ...t.iconos, propia: null } }]);
    expect(guardarTema({ ...t, nombre: "Dos" })).toEqual({ ok: true });
    expect(leerTemas().map((x) => x.nombre)).toEqual(["Dos"]);
    expect(borrarTema(t.id)).toBe(true);
    expect(leerTemas()).toEqual([]);
    datos.set(CLAVE_TEMAS, "{roto");
    expect(leerTemas()).toEqual([]);
  });
});

it("las piezas propias de cada área viajan con el tema", () => {
  const instalar = vi.fn(() => 1);
  registrarPieza("widgets", { empaquetar: (ids) => ids.filter((i) => i.startsWith("mio-")).map((id) => ({ id })), instalar });
  const piezas = empaquetarPiezas({ widgets: { porDefecto: "lino", porTipo: { CLOCK_DATE: "mio-1" } } });
  expect(piezas).toEqual({ widgets: [{ id: "mio-1" }] });
  instalarPiezas(piezas);
  expect(instalar).toHaveBeenCalledWith([{ id: "mio-1" }]);
});
