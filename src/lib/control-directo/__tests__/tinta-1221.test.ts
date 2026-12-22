/**
 * FTI1221A · Tinta del modo guía: modelo puro de trazos, geometría y límites.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * vectores de `tests/test_draw.py` y `DrawTests.swift` que no dependen de ventanas de macOS.
 */
import { describe, expect, it } from "vitest";
import { MAX_TRAZOS_POR_TURNO, parsearLinea } from "../gramatica";
import { crearOrden, tablaDeElementos, type Orden } from "../gramatica-tipos";
import { CapaTinta, MAX_EN_PANTALLA, MAX_FIJOS, type ResultadoTinta } from "../tinta";
import { controlFlecha, duracionTinta, suavizar } from "../tinta-geometria";

const elementos = tablaDeElementos({ 1: { role: "button" }, 2: { role: "textbox" } }, "t1");
function orden(linea: string): Orden {
  const p = parsearLinea(linea, { ancho: 800, alto: 600, elementos });
  if (p?.tipo !== "orden") throw new Error(`no es una orden: ${linea} ${JSON.stringify(p)}`);
  return p;
}
const reloj = { t: 0 };
const capa = () => new CapaTinta({ ahora: () => reloj.t, vista: { w: 800, h: 600 } });
const dibujar = (c: CapaTinta, linea: string) => c.aplicar(orden(linea), () => ({ x: 400, y: 300, w: 80, h: 24 }));
const trazo = (r: ResultadoTinta) => (r.ok ? r.trazo! : expect.fail(r.motivo));

describe("FTI1221A · capa de tinta", () => {
  it("circle 500 300 80: centro y radio en píxeles, sin reescalar, azul StarSeed", () => {
    const z = trazo(dibujar(capa(), "circle 500 300 80"));
    expect(z.geometria).toMatchObject({ centro: { x: 500, y: 300 }, radio: 80, rect: { x: 420, y: 220, w: 160, h: 160 } });
    expect(z.color).toBe("#007fff");
  });

  it("arrow 100 100 400 300: punta en (400,300) y curva hacia arriba", () => {
    const { punta } = trazo(dibujar(capa(), "arrow 100 100 400 300")).geometria!;
    expect(punta!.en).toEqual({ x: 400, y: 300 });
    expect(punta!.control!.y).toBeLessThan(200);
    expect(trazo(dibujar(capa(), "arrow 100 100 400 300 straight")).geometria!.punta!.control).toBeNull();
  });

  it("presupuesto por turno: el siguiente al máximo es draw_limit y no se añade; otro turno vuelve a dejar", () => {
    const c = capa();
    for (let i = 0; i < MAX_TRAZOS_POR_TURNO; i++) expect(dibujar(c, "box 1 1 5 5").ok).toBe(true);
    expect(dibujar(c, "box 1 1 5 5")).toMatchObject({ ok: false, codigo: "draw_limit" });
    expect(c.trazos()).toHaveLength(MAX_TRAZOS_POR_TURNO);
    c.nuevoTurno();
    expect(dibujar(c, "box 1 1 5 5").ok).toBe(true);
  });

  it("clear vacía; erase sin sitio ni nombre quita el último; erase @id y por zona, los suyos", () => {
    const c = capa();
    for (const l of ["box 10 10 20 20 @a", "circle 500 300 30", "line 0 0 50 50", "box 700 500 20 20"]) dibujar(c, l);
    c.aplicar(crearOrden("erase", {}, "erase", 0));
    expect(c.trazos().map((z) => z.forma)).toEqual(["box", "circle", "line"]);
    dibujar(c, "erase @a");
    expect(c.trazos().map((z) => z.forma)).toEqual(["circle", "line"]);
    dibujar(c, "erase 480 280 40 40");
    expect(c.trazos().map((z) => z.forma)).toEqual(["line"]);
    dibujar(c, "clear");
    expect(c.trazos()).toEqual([]);
  });

  it("test_draw.py: cada forma da su trazo (alias, rejilla de puntos, tinta, respuesta y paleta)", () => {
    const lineas = ['box 10 10 50 20 "Save" @s color=red keep', "rect 1 1 5 5", "ellipse 10 10 30 20", "line 0 0 50 50 width=6",
      "stroke 1 1 20 20 40 5 speed=slow", 'step 2 40 40 "Then this"', 'label 30 30 "Here"', 'text 10 10 "hi" blue',
      'card 30 30 "uno"', "pen 10 10 20 0 0 20", "highlighter 5 5 40 0", "highlight 4 10 80 16", 'answer "## Pasos"'];
    const c = capa();
    const z = lineas.map((l) => (c.nuevoTurno(), trazo(dibujar(c, l))));
    expect(z.map((t) => t.forma)).toEqual(["box", "box", "ellipse", "line", "stroke", "step", "label", "text", "card", "pen", "marker", "highlight", "answer"]);
    expect([z[0].color, z[0].ttl, z.at(-1)!.ttl, z.at(-1)!.geometria]).toEqual(["#dc143c", Infinity, Infinity, null]);
    expect(z[9].geometria!.puntos).toEqual([{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 30 }]);
    expect(trazo(dibujar(capa(), "box 1 1 5 5 color=#ff000040")).color).toBe("#ff000040");
  });

  it("#N se coloca sobre el rectángulo del elemento; sin él es stale_target; lo que no dibuja es bad_command", () => {
    const c = capa();
    expect(trazo(dibujar(c, "box #1")).geometria!.rect).toEqual({ x: 396, y: 296, w: 88, h: 32 });
    expect(trazo(dibujar(c, "step 2 #1")).geometria!.ancla).toEqual({ x: 396, y: 312 });
    const fin = trazo(dibujar(c, "arrow #1")).geometria!.punta!.en;
    expect(fin.x < 400 || fin.y < 300).toBe(true);
    expect(c.aplicar(orden("box #2"), () => null)).toMatchObject({ ok: false, codigo: "stale_target" });
    expect(c.aplicar(orden("click 10 10"))).toMatchObject({ ok: false, codigo: "bad_command" });
  });

  it("DrawBoard: caducan salvo keep, mismo @id sustituye, hay tope de fijos y sale el más antiguo", () => {
    reloj.t = 0;
    const c = capa();
    const turno = (l: string) => (c.nuevoTurno(), dibujar(c, l));
    for (let i = 0; i < MAX_FIJOS; i++) turno(`box 1 1 5 5 @k${i} keep`);
    expect(turno("box 1 1 5 5 @otro keep")).toMatchObject({ ok: false, codigo: "draw_limit" });
    expect(turno("box 9 9 5 5 @k0 keep").ok).toBe(true);
    reloj.t = 20_000;
    for (let i = MAX_FIJOS; i < MAX_EN_PANTALLA; i++) turno(`box 1 1 5 5 @n${i}`);
    expect(turno("box 1 1 5 5")).toMatchObject({ ok: true, quitados: [{ args: { id: `n${MAX_FIJOS}` } }] });
    reloj.t = 30_000;
    expect(c.trazos()).toHaveLength(MAX_FIJOS);
    const r = capa();
    for (const t of ["a", "b"]) expect(dibujar(r, `answer "${t}"`).ok).toBe(true);
    expect(dibujar(r, 'answer "c"')).toMatchObject({ ok: false, codigo: "draw_limit" });
    reloj.t = 0;
  });

  it("geometría: Catmull-Rom pasa por los puntos y el ritmo de la tinta queda entre 0,2 y 6 s", () => {
    const pts = [{ x: 0, y: 0 }, { x: 50, y: 40 }, { x: 100, y: 0 }];
    expect(suavizar(pts).map((s) => s.fin)).toEqual(pts.slice(1));
    expect(controlFlecha({ x: 0, y: 100 }, { x: 200, y: 100 })!.y).toBeLessThan(100);
    expect([duracionTinta([{ x: 0, y: 0 }, { x: 700, y: 0 }]), duracionTinta([pts[0], pts[0]])]).toEqual([1, 0.2]);
  });
});
