/**
 * FTI1221E · El modelo puede ver su propia tinta (opción «ver dibujos»).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * vectores de `tests/test_drive_draw_and_turns.py` y `src/freefall/brain/prompt.py` (bloque de dibujos visibles).
 */
import { describe, expect, it } from "vitest";
import { MAX_TRAZOS_POR_TURNO, parsearLinea } from "../gramatica";
import { CapaTinta, resumenTintaParaModelo, type Trazo } from "../tinta";
import { crearOrden, tablaDeElementos, type Orden } from "../gramatica-tipos";
import { construirContexto } from "../prompt-control";

const elementos = tablaDeElementos({ 1: { role: "button" }, 2: { role: "textbox" } }, "t1");
function orden(linea: string): Orden {
  const p = parsearLinea(linea, { ancho: 800, alto: 600, elementos });
  if (p?.tipo !== "orden") throw new Error(`no es una orden: ${linea} ${JSON.stringify(p)}`);
  return p;
}
const reloj = { t: 0 };
const capa = () => new CapaTinta({ ahora: () => reloj.t, vista: { w: 800, h: 600 } });
const dibujar = (c: CapaTinta, linea: string) => c.aplicar(orden(linea), () => ({ x: 400, y: 300, w: 80, h: 24 }));
const trazo = (r: { ok: boolean; trazo: Trazo | null }) => (r.ok ? r.trazo! : expect.fail("no ok"));

describe("FTI1221E · resumenTintaParaModelo", () => {
  it("con verDibujos:false el contexto no contiene la sección de dibujos", () => {
    const c = capa();
    for (const l of ["box 10 10 20 20", "circle 500 300 80", "arrow 100 100 400 300"]) dibujar(c, l);
    const tinta = c.trazos();
    const resumen = resumenTintaParaModelo(tinta, 12);
    expect(resumen).toBe("");
  });

  it("con true y 15 trazos solo entran 12 y el resumen cabe en el tope", () => {
    const c = capa();
    for (let i = 0; i < 15; i++) {
      c.nuevoTurno();
      dibujar(c, `box ${10 + i * 10} ${10 + i * 10} 20 20`);
    }
    const tinta = c.trazos();
    expect(tinta).toHaveLength(15);
    const resumen = resumenTintaParaModelo(tinta, 12, true);
    const lineas = resumen.split("\n").filter(Boolean);
    expect(lineas).toHaveLength(13); // 1 header + 12 drawings
    const totalChars = resumen.length;
    expect(totalChars).toBeLessThanOrEqual(2000);
  });

  it("una etiqueta de trazo que parece clave sale como [oculto]", () => {
    const c = capa();
    c.nuevoTurno();
    dibujar(c, 'box 10 10 50 20 "ghp_abcdefghijklmnopqrstuvwxyz" @k1');
    c.nuevoTurno();
    dibujar(c, 'label 100 100 "sk-1234567890abcdef"');
    const tinta = c.trazos();
    const resumen = resumenTintaParaModelo(tinta, 12, true);
    expect(resumen).toContain("[oculto]");
    expect(resumen).not.toContain("ghp_");
    expect(resumen).not.toContain("sk-");
  });

  it("formatos esperados: circle at 500,300 r80 #3, arrow from 100,100 to 400,300 #2", () => {
    const c = capa();
    c.nuevoTurno();
    dibujar(c, "circle 500 300 80");
    c.nuevoTurno();
    dibujar(c, "arrow 100 100 400 300");
    c.nuevoTurno();
    dibujar(c, "box 50 50 100 80");
    c.nuevoTurno();
    dibujar(c, 'step 1 200 200 "Paso 1"');
    c.nuevoTurno();
    dibujar(c, 'label 300 300 "Etiqueta"');
    c.nuevoTurno();
    dibujar(c, 'answer "Respuesta"');
    const tinta = c.trazos();
    const resumen = resumenTintaParaModelo(tinta, 12, true);
    expect(resumen).toContain("circle at 500,300 r80");
    expect(resumen).toContain("arrow from 100,100 to 400,300");
    expect(resumen).toContain("box at 50,50 100x80");
    expect(resumen).toContain("step 1 at 200,200");
    expect(resumen).toContain("label at 300,300");
    expect(resumen).toContain("answer");
  });

  it("respuestas (answer) no incluyen el texto completo", () => {
    const c = capa();
    c.nuevoTurno();
    dibujar(c, 'answer "Respuesta simple"');
    const tinta = c.trazos();
    const resumen = resumenTintaParaModelo(tinta, 12, true);
    expect(resumen).toContain("answer");
    expect(resumen).not.toContain("Respuesta");
    expect(resumen).not.toContain("simple");
  });
});

describe("FTI1221E · integración en construirContexto", () => {
  it("con verDibujos:false el contexto no tiene sección de tinta", () => {
    const c = capa();
    for (const l of ["box 10 10 20 20", "circle 500 300 80"]) dibujar(c, l);
    const ctx = construirContexto({
      tarea: "test",
      cuadro: { ancho: 800, alto: 600, t: 1.0 },
      turno: 1,
      maxTurnos: 6,
      modo: "guia",
      elementos: [],
      tinta: c.trazos(),
      verDibujos: false,
    });
    expect(ctx).not.toContain("Your drawings");
    expect(ctx).not.toContain("circle at");
  });

  it("con verDibujos:true el contexto incluye la sección de tinta", () => {
    const c = capa();
    c.nuevoTurno();
    dibujar(c, "circle 500 300 80");
    const ctx = construirContexto({
      tarea: "test",
      cuadro: { ancho: 800, alto: 600, t: 1.0 },
      turno: 1,
      maxTurnos: 6,
      modo: "guia",
      elementos: [],
      tinta: c.trazos(),
      verDibujos: true,
    });
    expect(ctx).toContain("Your drawings");
    expect(ctx).toContain("circle at 500,300 r80");
  });
});
