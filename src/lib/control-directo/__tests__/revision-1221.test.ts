// @vitest-environment jsdom
/**
 * FRV1221A · regresiones de la revisión adversarial del control directo (revision-adversarial-1221.md).
 * Las sondas P1-P15 del revisor afirmaban que el defecto existía; aquí van con la aserción invertida,
 * más los casos de cada arreglo. Vectores de Freefall: `brain/loop.py` (`_plan`, `_turn` con
 * `truncated`, `_settle` + `verify_done`, `_skip_stopped`), `killswitch.py` y `safety/gate.py`.
 * Deterministas y sin red: planificadores de guion, enrutadores falsos, reloj falso, puertos inyectados.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { crearRegistroBloqueos } from "../bloqueo-agente";
import { esCampoSeguro, pareceClave } from "../campo-seguro";
import { crearCompuerta, normalizarPermiso, pasarCompuerta, permisoEfectivo } from "../compuerta";
import { crearControlDirecto } from "../crear-control";
import { EjecutorControl, ejecutarOrden, ejecutorSesionDe, informaCampoSeguro } from "../ejecutor";
import { publicarTablaDom } from "../ejecutor-dom";
import { FocoPrevisto } from "../foco-previsto";
import { parsearLinea } from "../gramatica";
import { crearPlanificador, type EnrutadorFn } from "../planificador";
import {
  MENSAJE_SESION_OCUPADA,
  SesionControl,
  accionDeOrden,
  crearPlanificadorFalso,
  type CompuertaFn,
  type DecisorFn,
  type EjecutorFn,
  type ObservacionSesion,
  type Planificador,
} from "../sesion";
import { AVISO_TRUNCADA } from "../sesion-turnos";

const tranquilo: DecisorFn = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 });
const abierta: CompuertaFn = async (_a, c) => ({ ejecutar: true, modo: c.modo, requiereConfirmacion: false, veredicto: "permitir" });
function reloj() {
  let t = 0;
  return () => (t += 1);
}
function orden(l: string, op: Parameters<typeof parsearLinea>[1] = { ancho: 800, alto: 600 }) {
  const p = parsearLinea(l, op);
  if (!p || p.tipo !== "orden") throw new Error(l);
  return p;
}
function acc(l: string) {
  return accionDeOrden(orden(l));
}
function elementoEn(x: number, y: number): Element | null {
  for (const el of Array.from(document.querySelectorAll("[data-r]"))) {
    const [ex, ey, w, h] = (el.getAttribute("data-r") as string).split(",").map(Number);
    if (x >= ex && x < ex + w && y >= ey && y < ey + h) return el;
  }
  return null;
}
const mausbotLibre = () => ({ puedeActuar: vi.fn(async () => ({ ok: true })), anunciarAccion: vi.fn() });

afterEach(() => {
  document.body.innerHTML = "";
});

// ── ALTA-1 · foco línea a línea ───────────────────────────────────────────────

describe("ALTA-1 · el foco previsto avanza línea a línea (Freefall `_plan`)", () => {
  const buscador = { role: "searchbox", name: "Buscar", x: 0, y: 0, w: 200, h: 30 };
  const chat = { role: "textarea", name: "Mensaje a Ana", x: 300, y: 480, w: 400, h: 60 };
  const boton = { role: "AXButton", title: "Archivar", x: 600, y: 10, w: 80, h: 30 };

  it("P9 invertida: clic en el chat, escribir y Return en el mismo turno → Return pregunta y no sale", async () => {
    const observar = (): ObservacionSesion => ({ ancho: 800, alto: 600, foco: buscador as never, infos: [buscador, chat] as never, elementos: [], firma: "f" });
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const control = crearControlDirecto({
      modo: "conducir",
      planificador: crearPlanificadorFalso([["click 400 500", 'type "te quiero dejar"', "press return"]]),
      decisor: tranquilo,
      ejecutor,
      observar,
      bloqueos: crearRegistroBloqueos(),
      reloj: reloj(),
    });
    const r = await control.ejecutar("x");
    expect(r.final).toBe("needs_confirmation");
    expect(r.pendiente?.linea).toBe("press return");
    expect(r.pendiente?.razon).toMatch(/textarea.*Return puede enviar/);
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).toEqual(["click 400 500", 'type "te quiero dejar"']);
    // El ejecutor recibe el foco previsto (el chat), no el del principio del turno (el buscador).
    expect(ejecutor.mock.calls[1][1]?.compuerta?.foco).toMatchObject({ name: "Mensaje a Ana" });
  });

  it("tras un clic en un botón, el foco queda desconocido y Return pregunta", () => {
    const p = new FocoPrevisto({ infos: [chat, boton], foco: chat });
    expect(p.planificar(orden("click 610 20")).foco).toBe(chat);
    const ret = p.planificar(orden("press return"));
    expect(ret.foco).toBeNull();
    const d = pasarCompuerta(acc("press return"), { modo: "conducir", nivelDestino: "controlar", foco: ret.foco, objetivos: ret.objetivos });
    expect(d.veredicto).toBe("confirmar");
    expect(d.motivo).toMatch(/no se sabe qué tiene el foco/);
  });

  it("un Tab tecleado deja el foco desconocido; hold cmd queda retenido para la línea siguiente", () => {
    const p = new FocoPrevisto({ infos: [chat], foco: chat });
    p.planificar(orden('type "hola\\t"'));
    expect(p.focoActual).toBeNull();
    const q = new FocoPrevisto({ foco: chat, app: "Notas" });
    q.planificar(orden("hold cmd"));
    const sig = q.planificar(orden("press return"));
    expect(sig.retenidas).toEqual(["cmd"]);
    // Con Cmd retenido, las teclas pueden ir a otra app: la app prevista queda desconocida.
    expect(q.planificar(orden("press a")).app).toBeNull();
  });

  it("el ejecutor dentro del OS mira el foco real: si no es el previsto, vuelve a pasar la compuerta sin la exención de la sesión", async () => {
    document.body.innerHTML = `<button id="b">Borrar todo</button>`;
    (document.getElementById("b") as HTMLButtonElement).focus();
    const ej = new EjecutorControl(
      { destino: "os", modo: "conducir", nivelDestino: "controlar", compuerta: { foco: { role: "AXTextField", title: "Buscar", x: 0, y: 0, w: 100, h: 20 } } },
      { mausbot: mausbotLibre(), dom: { elementoEn } as never },
    );
    const r = await ej.ejecutar(orden("press return"), { permitidaPorSesion: true });
    expect(r.ejecutado).toBe(false);
    expect(r.codigo).toBe("needs_confirmation");
    expect(r.motivo).toMatch(/foco real .* no es el previsto/);
    // Con la confirmación de la persona sobre OTRO foco, tampoco: el objetivo cambió.
    const c = await ej.ejecutar(orden("press return"), { permitidaPorSesion: true, confirmado: true });
    expect(c).toMatchObject({ ok: false, codigo: "target_changed" });
  });
});

// ── ALTA-2 · línea cortada ────────────────────────────────────────────────────

describe("ALTA-2 · una línea cortada a mitad nunca se ejecuta", () => {
  it("P12 invertida: el eslabón falla a mitad de «click 640 300» → «click 640 3» no sale", async () => {
    const enrutador: EnrutadorFn = async (p) => {
      p.onChunk?.("click 10 10\n");
      p.onChunk?.("click 640 3");
      throw new Error("conexión cortada");
    };
    const planificador = crearPlanificador({ cadena: [{ fuente: "externo-gratis" }], enrutador });
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const control = crearControlDirecto({ modo: "conducir", planificador, decisor: tranquilo, compuerta: abierta, ejecutor, bloqueos: crearRegistroBloqueos(), reloj: reloj(), cuadro: { ancho: 800, alto: 600 }, limites: { turnos: 1 } });
    const r = await control.ejecutar("x");
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).toEqual(["click 10 10"]);
    expect(r.final).toBe("error");
    expect(r.codigo).toBe("planner_failed");
    expect(planificador.intentos[0]).toMatchObject({ estado: "cortado" });
  });

  it("límite de tokens del modelo (`truncado`): la línea a medias no corre, el modelo lo sabe y la sesión sigue", async () => {
    let llamada = 0;
    const enrutador: EnrutadorFn = async (p) => {
      llamada += 1;
      if (llamada === 1) {
        p.onChunk?.("click 10 10\n");
        p.onChunk?.("click 640 3");
        return { text: "", truncado: true, route: { sourceId: "x", model: "y", free: true } };
      }
      p.onChunk?.("done\n");
      return { text: "", route: { sourceId: "x", model: "y", free: true } };
    };
    const planificador = crearPlanificador({ cadena: [{ fuente: "externo-gratis" }], enrutador });
    const vistos: string[] = [];
    const espia: Planificador = { ...planificador, turno: (e, n, s) => { vistos.push(e.contexto); return planificador.turno(e, n, s); } };
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const control = crearControlDirecto({ modo: "conducir", planificador: espia, decisor: tranquilo, compuerta: abierta, ejecutor, bloqueos: crearRegistroBloqueos(), reloj: reloj(), cuadro: { ancho: 800, alto: 600 } });
    const r = await control.ejecutar("x");
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).toEqual(["click 10 10", "done"]);
    expect(r.final).toBe("done");
    expect(vistos[1]).toContain(AVISO_TRUNCADA);
  });

  it("SSE local con finish_reason «length»: el flujo lanza RespuestaTruncada al final", async () => {
    const enc = new TextEncoder();
    const cuerpo = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "click 1 1\nclick 2" }, finish_reason: "length" }] })}\n\ndata: [DONE]\n\n`));
        c.close();
      },
    });
    const { textoDeSSE } = await import("../planificador");
    const leido: string[] = [];
    await expect(
      (async () => {
        for await (const t of textoDeSSE(cuerpo)) leido.push(t);
      })(),
    ).rejects.toThrow(/límite de tokens/);
    expect(leido.join("")).toBe("click 1 1\nclick 2");
  });
});

// ── ALTA-3 · una petición nueva con un bucle vivo ─────────────────────────────

describe("ALTA-3 · una petición nueva no rearma la parada mientras corre otra", () => {
  it("P2 invertida: tras Esc×2, otra petición se rechaza y la tarea A no saca ninguna línea más", async () => {
    let soltarA!: () => void;
    const barreraA = new Promise<void>((r) => (soltarA = r));
    const planificador: Planificador = {
      async *generar(peticion: string) {
        if (peticion === "A") {
          yield "click 1 1\n";
          await barreraA;
          yield "click 2 2\n";
        } else yield "done\n";
      },
    };
    const ejecutadas: string[] = [];
    const ejecutor = vi.fn<EjecutorFn>(async (a) => {
      ejecutadas.push(a.orden!.raw);
      return { ok: true };
    });
    const compuerta: CompuertaFn = async (_a, c) =>
      c.dobleEscActivo ? { ejecutar: false, modo: c.modo, requiereConfirmacion: false, detener: true, motivo: "esc" } : { ejecutar: true, modo: c.modo, requiereConfirmacion: false, veredicto: "permitir" };
    const control = crearControlDirecto({ modo: "conducir", planificador, decisor: tranquilo, compuerta, ejecutor, bloqueos: crearRegistroBloqueos(), reloj: reloj(), cuadro: { ancho: 800, alto: 600 } });
    const pA = control.ejecutar("A");
    await new Promise((r) => setTimeout(r, 10));
    expect(ejecutadas).toEqual(["click 1 1"]);
    expect(control.enCurso).toBe(true);
    control.registrarEsc(100);
    expect(control.registrarEsc(200)).toBe(true);
    const rB = await control.ejecutar("B");
    expect(rB).toMatchObject({ final: "error", codigo: "session_busy", mensaje: MENSAJE_SESION_OCUPADA });
    expect(control.parada.activa).toBe(true);
    soltarA();
    const rA = await pA;
    expect(ejecutadas).toEqual(["click 1 1"]);
    expect(rA.final).toBe("stopped");
    expect(control.enCurso).toBe(false);
    // Ya sin bucle, una petición nueva sí rearma y corre.
    const rC = await control.ejecutar("C");
    expect(rC.final).toBe("done");
    expect(control.parada.activa).toBe(false);
  });

  it("confirmar() y reanudar() también se rechazan con un bucle vivo", async () => {
    let soltar!: () => void;
    const barrera = new Promise<void>((r) => (soltar = r));
    const planificador: Planificador = {
      async *generar() {
        await barrera;
        yield "done\n";
      },
    };
    const s = new SesionControl({ planificador, decisor: tranquilo, compuerta: abierta, ejecutor: async () => ({ ok: true }), modo: "conducir", nivelDestino: "controlar", bloqueos: crearRegistroBloqueos(), reloj: reloj() });
    const p = s.iniciar("x");
    expect((await s.iniciar("y")).codigo).toBe("session_busy");
    expect((await s.confirmar(true)).codigo).toBe("session_busy");
    expect((await s.reanudar()).codigo).toBe("session_busy");
    soltar();
    expect((await p).final).toBe("done");
  });
});

// ── ALTA-4 · valores secretos en la tabla ─────────────────────────────────────

describe("ALTA-4 · la tabla que lee el modelo esconde los valores secretos con la regla de la compuerta", () => {
  it("P14 invertida: Contraseña (type=text), PIN, Clave de API y token no enseñan su valor; un campo normal sí", () => {
    const clave = ["sk", "prueba", "1234567890abcdef"].join("-");
    document.body.innerHTML =
      `<label for="p">Contraseña</label><input id="p" type="text" value="hunter2">` +
      `<input aria-label="PIN" value="4321">` +
      `<input aria-label="Clave de API" id="k">` +
      `<input aria-label="Token de acceso" value="abc">` +
      `<input aria-label="Referencia" id="r">` +
      `<input aria-label="Ciudad" value="Lima">`;
    (document.getElementById("k") as HTMLInputElement).value = clave;
    (document.getElementById("r") as HTMLInputElement).value = clave;
    for (const el of Array.from(document.querySelectorAll("input"))) {
      (el as HTMLElement).getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width: 100, height: 20, right: 100, bottom: 20, toJSON() {} }) as DOMRect;
    }
    const t = publicarTablaDom({ viewport: { ancho: 800, alto: 600 } });
    const texto = t.lineas.join("\n");
    for (const secreto of ["hunter2", "4321", clave, '"abc"']) expect(texto).not.toContain(secreto);
    expect(texto).toContain("Lima");
    // Una sola regla: lo que la tabla esconde, la compuerta lo trata como campo seguro.
    const seguros = t.dom.entradas.map((e) => esCampoSeguro({ ...e.info, value: e.info.value }));
    expect(seguros.slice(0, 4)).toEqual([true, true, true, true]);
    expect(esCampoSeguro({ role: "AXTextField", label: "Referencia", value: clave })).toBe(true);
    expect(esCampoSeguro({ role: "AXTextField", label: "Ciudad", value: "Lima" })).toBe(false);
  });

  it("forma de clave: prefijos conocidos y palabras largas con letras y cifras; textos, correos y URLs no", () => {
    expect(pareceClave(["ghp", "x".repeat(12) + "1"].join("_"))).toBe(true);
    expect(pareceClave(Array.from({ length: 11 }, (_, i) => `${String.fromCharCode(65 + i)}${i}`).join(""))).toBe(true);
    expect(pareceClave("una frase con espacios 1234567890")).toBe(false);
    expect(pareceClave("persona@ejemplo.com")).toBe(false);
    expect(pareceClave("https://ejemplo.com/ruta/123456789")).toBe(false);
    expect(pareceClave("Lima")).toBe(false);
  });
});

// ── ALTA-5 · otra neurona sin foco observado ──────────────────────────────────

describe("ALTA-5 · escribir en otra neurona sin saber qué tiene el foco", () => {
  it("P3 invertida: type no sale en silencio; pregunta, y solo con el sí de la persona va al canal", async () => {
    const mandarOrden = vi.fn(async () => ({ tipo: "respuesta" as const, nonce: "", ok: true, motivo: "" }));
    const control = crearControlDirecto({
      destino: "otra-neurona",
      neuronaDestino: "n2",
      modo: "conducir",
      cuadro: { ancho: 800, alto: 600 },
      planificador: crearPlanificadorFalso([['type "hunter2"'], ["done"]]),
      decisor: tranquilo,
      puertos: { canalRemoto: { mandarOrden } },
      bloqueos: crearRegistroBloqueos(),
      reloj: reloj(),
    });
    const r = await control.ejecutar("escribe la clave");
    expect(mandarOrden).not.toHaveBeenCalled();
    expect(r.final).toBe("needs_confirmation");
    expect(r.pendiente?.razon).toMatch(/campo seguro/);
    const r2 = await control.confirmar(true);
    expect(mandarOrden).toHaveBeenCalledWith("n2", "texto", { texto: "hunter2" }, expect.anything());
    expect(r2.final).toBe("done");
  });

  it("con el foco observado y normal, escribe sin preguntar; si es seguro, nunca", () => {
    const base = { modo: "conducir" as const, nivelDestino: "controlar" as const, focoRemoto: true };
    expect(pasarCompuerta(acc('type "hola"'), { ...base, foco: null }).veredicto).toBe("confirmar");
    expect(pasarCompuerta(acc("press volumeup"), { ...base, foco: null }).veredicto).toBe("permitir");
    expect(pasarCompuerta(acc('type "hola"'), { ...base, foco: { role: "AXTextField", label: "Ciudad" } }).veredicto).toBe("permitir");
    expect(pasarCompuerta(acc('type "hola"'), { ...base, foco: { role: "AXTextField", label: "PIN" } }).veredicto).toBe("denegar");
  });

  it("si la neurona destino informa de un campo seguro, el ejecutor para con secure_field", async () => {
    const mandarOrden = vi.fn(async () => ({ tipo: "respuesta" as const, nonce: "", ok: true, motivo: "", resultado: { campoSeguro: true } }));
    const r = await ejecutarOrden(orden('type "hola"'), { destino: "otra-neurona", neuronaDestino: "n2", modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 800, alto: 600 } }, { canalRemoto: { mandarOrden } }, { confirmado: true });
    expect(r.codigo).toBe("secure_field");
    expect(informaCampoSeguro({ tipo: "respuesta", nonce: "", ok: false, motivo: "secure_field: contraseña" })).toBe(true);
    expect(informaCampoSeguro({ tipo: "respuesta", nonce: "", ok: true, motivo: "" })).toBe(false);
  });
});

// ── MEDIA-1 · confirmado solo si la persona confirmó ──────────────────────────

describe("MEDIA-1 · `confirmado` solo en lo que la persona aceptó", () => {
  it("P1 invertida: en segundo plano el Mausbot pide confirmación y la sesión pregunta en vez de saltarla", async () => {
    document.body.innerHTML = `<button id="b" data-r="0,0,400,300">Uno</button>`;
    let clics = 0;
    document.getElementById("b")!.addEventListener("click", () => (clics += 1));
    const puedeActuar = vi.fn(async () => ({ ok: true, requiereConfirmacion: true, motivo: "Acción no reversible: requiere confirmación." }));
    const control = crearControlDirecto({
      modo: "fondo",
      planificador: crearPlanificadorFalso([["click 50 25"], ["done"]]),
      decisor: tranquilo,
      verificarHecho: false,
      puertos: { mausbot: { puedeActuar, anunciarAccion: vi.fn() }, dom: { elementoEn, resaltar: () => {} } as never },
      bloqueos: crearRegistroBloqueos(),
      reloj: reloj(),
    });
    const r = await control.ejecutar("pulsa el botón");
    expect(puedeActuar).toHaveBeenCalled();
    expect(clics).toBe(0);
    expect(r.final).toBe("needs_confirmation");
    expect(r.pendiente?.de).toBe("ejecutor");
    const r2 = await control.confirmar(true);
    expect(clics).toBe(1);
    expect(r2.final).toBe("done");
  });

  it("con la pregunta en línea, el «no» deja la línea sin salir", async () => {
    document.body.innerHTML = `<button id="b" data-r="0,0,400,300">Uno</button>`;
    let clics = 0;
    document.getElementById("b")!.addEventListener("click", () => (clics += 1));
    const confirmar = vi.fn(async () => false);
    const control = crearControlDirecto({
      modo: "fondo",
      planificador: crearPlanificadorFalso([["click 50 25"], ["done"]]),
      decisor: tranquilo,
      verificarHecho: false,
      confirmar,
      puertos: { mausbot: { puedeActuar: async () => ({ ok: true, requiereConfirmacion: true }), anunciarAccion: vi.fn() }, dom: { elementoEn, resaltar: () => {} } as never },
      bloqueos: crearRegistroBloqueos(),
      reloj: reloj(),
    });
    await control.ejecutar("pulsa el botón");
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(clics).toBe(0);
  });
});

// ── MEDIA-2 · permisos del agente prestado ────────────────────────────────────

describe("MEDIA-2 · el permiso de quien pidió el agente lo limita todo", () => {
  const base = { modo: "conducir" as const, nivelDestino: "controlar" as const, app: "Terminal", foco: null };
  it("P6 invertida: «controlar» del solicitante no da terminal ni ajustes", () => {
    const prestado = pasarCompuerta(acc('type "ls"'), { ...base, permisoDestino: "ajustes", agentePrestado: { permisoSolicitante: "controlar" } });
    expect(prestado.veredicto).toBe("denegar");
    expect(permisoEfectivo({ nivelDestino: "controlar", permisoDestino: "ajustes", agentePrestado: { permisoSolicitante: "controlar" } })).toBe("actuar");
    expect(permisoEfectivo({ nivelDestino: "controlar", permisoDestino: "ajustes", agentePrestado: { permisoSolicitante: "administrar" } })).toBe("ajustes");
    expect(pasarCompuerta(acc('type "ls"'), { ...base, permisoDestino: "controlar" }).veredicto).toBe("denegar");
  });
  it("normaliza los niveles del control remoto; lo desconocido vale «ver»", () => {
    expect(normalizarPermiso("controlar")).toBe("actuar");
    expect(normalizarPermiso("modificar")).toBe("terminal");
    expect(normalizarPermiso("administrar")).toBe("ajustes");
    expect(normalizarPermiso("ver")).toBe("ver");
    expect(normalizarPermiso("raro" as never)).toBe("ver");
  });
});

// ── MEDIA-3 · confirmación tardía ─────────────────────────────────────────────

describe("MEDIA-3 · una confirmación aceptada tarde vuelve a mirar la pantalla", () => {
  const pregunta: CompuertaFn = async (a, c) =>
    a.orden?.verbo === "click" ? { ejecutar: false, modo: c.modo, requiereConfirmacion: true, veredicto: "confirmar", motivo: "riesgo" } : { ejecutar: true, modo: c.modo, requiereConfirmacion: false, veredicto: "permitir" };

  it("P4 invertida: si la pantalla cambió mientras esperaba, la línea no corre y se replanifica", async () => {
    let n = 0;
    const observar = vi.fn((): ObservacionSesion => ({ ancho: 800, alto: 600, firma: `v${n}`, elementos: [] }));
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const control = crearControlDirecto({ modo: "conducir", planificador: crearPlanificadorFalso([["click 10 10"], ["done"]]), decisor: tranquilo, compuerta: pregunta, ejecutor, observar, bloqueos: crearRegistroBloqueos(), reloj: reloj() });
    expect((await control.ejecutar("x")).final).toBe("needs_confirmation");
    n = 99;
    const r = await control.confirmar(true);
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).not.toContain("click 10 10");
    expect(r.plan.some((l) => l.linea === "click 10 10" && l.veredicto === "replanificar")).toBe(true);
    expect(r.final).toBe("done");
  });

  it("con la misma pantalla, se vuelve a observar antes de ejecutar y la línea corre", async () => {
    const observar = vi.fn((): ObservacionSesion => ({ ancho: 800, alto: 600, firma: "igual", elementos: [] }));
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const control = crearControlDirecto({ modo: "conducir", planificador: crearPlanificadorFalso([["click 10 10"], ["done"]]), decisor: tranquilo, compuerta: pregunta, ejecutor, observar, bloqueos: crearRegistroBloqueos(), reloj: reloj() });
    await control.ejecutar("x");
    const antes = observar.mock.calls.length;
    await control.confirmar(true);
    const ordenEjec = ejecutor.mock.invocationCallOrder[0];
    const ultimaObsAntes = observar.mock.invocationCallOrder.slice(antes).filter((o) => o < ordenEjec);
    expect(ultimaObsAntes.length).toBeGreaterThan(0);
    expect(ejecutor.mock.calls[0][0].orden?.raw).toBe("click 10 10");
    expect(ejecutor.mock.calls[0][1]?.confirmado).toBe(true);
  });

  it("caduca: pasados 60 s (configurable) la confirmación ya no vale", async () => {
    let t = 0;
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const control = crearControlDirecto({ modo: "conducir", planificador: crearPlanificadorFalso([["click 10 10"], ["done"]]), decisor: tranquilo, compuerta: pregunta, ejecutor, observar: () => ({ ancho: 800, alto: 600, firma: "igual" }), bloqueos: crearRegistroBloqueos(), reloj: () => t });
    await control.ejecutar("x");
    t += 61_000;
    const r = await control.confirmar(true);
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).not.toContain("click 10 10");
    expect(r.confirmadas.join("\n")).toMatch(/confirmation expired/);
    // Con un plazo más largo, la misma espera sí vale.
    t = 0;
    const c2 = crearControlDirecto({ modo: "conducir", planificador: crearPlanificadorFalso([["click 10 10"], ["done"]]), decisor: tranquilo, compuerta: pregunta, ejecutor, observar: () => ({ ancho: 800, alto: 600, firma: "igual" }), bloqueos: crearRegistroBloqueos(), reloj: () => t, caducidadConfirmacionMs: 120_000 });
    await c2.ejecutar("x");
    t += 61_000;
    await c2.confirmar(true);
    expect(ejecutor.mock.calls.map((c) => c[0].orden?.raw)).toContain("click 10 10");
  });
});

// ── MEDIA-4 · parar corta el flujo del modelo ─────────────────────────────────

describe("MEDIA-4 · Parar y Esc×2 cortan el flujo del modelo y sueltan el cerrojo", () => {
  it("P13 invertida: tras detener, el enrutador recibe la señal abortada y la sesión vuelve enseguida", async () => {
    let senal: AbortSignal | undefined;
    const enrutador: EnrutadorFn = (p) =>
      new Promise((res, rej) => {
        senal = p.signal;
        p.onChunk?.("click 1 1\n");
        p.signal?.addEventListener("abort", () => rej(new DOMException("parado", "AbortError")));
        void res;
      });
    const planificador = crearPlanificador({ cadena: [{ fuente: "externo-gratis" }], enrutador });
    const bloqueos = crearRegistroBloqueos();
    const ejecutor = vi.fn<EjecutorFn>(async () => {
      control.detener();
      return { ok: true };
    });
    const control = crearControlDirecto({ modo: "conducir", planificador, decisor: tranquilo, compuerta: abierta, ejecutor, bloqueos, reloj: reloj(), cuadro: { ancho: 800, alto: 600 } });
    const p = control.ejecutar("x");
    const r = await Promise.race([p, new Promise((res) => setTimeout(() => res("colgado"), 300))]);
    expect(r).not.toBe("colgado");
    expect((r as { final: string }).final).toBe("stopped");
    expect(senal?.aborted).toBe(true);
    // El cerrojo de la neurona quedó libre.
    const soltar = bloqueos.tomar("esta-neurona", "otro-agente");
    expect(soltar).not.toBeNull();
    soltar?.();
  });

  it("un enrutador que nunca contesta: Esc×2 despierta al bucle sin esperar al modelo", async () => {
    const enrutador: EnrutadorFn = (p) => new Promise(() => void p);
    const planificador = crearPlanificador({ cadena: [{ fuente: "externo-gratis" }], enrutador });
    const control = crearControlDirecto({ modo: "conducir", planificador, decisor: tranquilo, compuerta: abierta, ejecutor: async () => ({ ok: true }), bloqueos: crearRegistroBloqueos(), reloj: reloj(), cuadro: { ancho: 800, alto: 600 } });
    const p = control.ejecutar("x");
    await new Promise((r) => setTimeout(r, 5));
    control.registrarEsc(10);
    control.registrarEsc(20);
    const r = await Promise.race([p, new Promise((res) => setTimeout(() => res("colgado"), 300))]);
    expect((r as { final: string }).final).toBe("stopped");
  });
});

// ── MEDIA-5 · lo que no se hizo no se da por hecho ────────────────────────────

describe("MEDIA-5 · `open` con «pedir» pregunta de verdad y `ok` sin efecto no es «(ok)»", () => {
  it("P15 invertida: el ejecutor de sesión devuelve needs_confirmation y no abre; con confirmado, abre", async () => {
    const abrir = vi.fn(async () => ({ ok: true }));
    const ej = new EjecutorControl({ destino: "os", modo: "conducir", nivelDestino: "controlar", politicaEnlaces: "pedir" }, { mausbot: mausbotLibre(), dom: { abrir } as never });
    const fn = ejecutorSesionDe(ej);
    const o = orden('open "https://example.com"', {});
    const r = await fn(accionDeOrden(o), { permitidaPorSesion: true, compuerta: { foco: null } });
    expect(r).toMatchObject({ ok: false, codigo: "needs_confirmation" });
    expect(abrir).not.toHaveBeenCalled();
    const r2 = await fn(accionDeOrden(o), { confirmado: true, compuerta: { foco: null } });
    expect(r2.ok).toBe(true);
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("en la sesión: crearControlDirecto expone politicaEnlaces y la persona decide", async () => {
    const abrir = vi.fn(async () => ({ ok: true }));
    const control = crearControlDirecto({
      modo: "conducir",
      politicaEnlaces: "pedir",
      planificador: crearPlanificadorFalso([['open "https://example.com"'], ["done"]]),
      decisor: tranquilo,
      compuerta: abierta,
      verificarHecho: false,
      puertos: { mausbot: mausbotLibre(), dom: { abrir } as never },
      bloqueos: crearRegistroBloqueos(),
      reloj: reloj(),
    });
    const r = await control.ejecutar("lee el artículo del enlace");
    expect(r.final).toBe("needs_confirmation");
    expect(abrir).not.toHaveBeenCalled();
    await control.confirmar(true);
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("un destino que contesta ok sin hacerlo queda como «no corrió», no como «(ok)»", async () => {
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true, resultado: { ok: true, ejecutado: false, via: "none", motivo: "nada que hacer" } }));
    const s = new SesionControl({ planificador: crearPlanificadorFalso([["click 10 10"], ["done"]]), decisor: tranquilo, compuerta: abierta, ejecutor, modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 800, alto: 600 }, bloqueos: crearRegistroBloqueos(), reloj: reloj() });
    const r = await s.iniciar("x");
    expect(r.plan[0]).toMatchObject({ linea: "click 10 10", ejecutada: false, codigo: "not_run" });
    expect(r.confirmadas[0]).toMatch(/did not run/);
    expect(r.ordenesEjecutadas[0].ejecutada).toBe(false);
  });
});

// ── MEDIA-6 · verify_done ─────────────────────────────────────────────────────

describe("MEDIA-6 · «done» se verifica (Freefall `verify_done`, estado `unverified`)", () => {
  const viva = () => {
    let v = 0;
    return {
      observar: (): ObservacionSesion => ({ ancho: 800, alto: 600, firma: `v${v}`, elementos: [] }),
      ejecutor: vi.fn<EjecutorFn>(async (a) => {
        if (a.orden?.verbo === "click") v += 1;
        return { ok: true };
      }),
    };
  };
  const base = (extra: Partial<ConstructorParameters<typeof SesionControl>[0]>) =>
    new SesionControl({ planificador: crearPlanificadorFalso([["done"]]), decisor: tranquilo, compuerta: abierta, modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 800, alto: 600 }, bloqueos: crearRegistroBloqueos(), reloj: reloj(), ...extra });

  it("step_done por debajo del umbral: sigue otro turno con el aviso; sin turnos, `unverified`", async () => {
    const pantalla = viva();
    const verificarHecho = vi.fn(async () => 0.2);
    const plan = crearPlanificadorFalso([["click 10 10", "done"], ["click 20 20", "done"]]);
    const r = await base({ planificador: plan, observar: pantalla.observar, ejecutor: pantalla.ejecutor, verificarHecho, limites: { turnos: 2 } }).iniciar("x");
    expect(verificarHecho).toHaveBeenCalledTimes(2);
    expect(plan.llamadas[1].contexto).toMatch(/Verifier thinks the task is not done yet \(p=0.20\)/);
    expect(r.final).toBe("unverified");
    expect(r.mensaje).toMatch(/no se pudo comprobar/);
  });

  it("sin veredicto de step_done: `unverified` (no se repite la acción)", async () => {
    const pantalla = viva();
    const r = await base({ planificador: crearPlanificadorFalso([["click 10 10", "done"]]), observar: pantalla.observar, ejecutor: pantalla.ejecutor, verificarHecho: async () => null }).iniciar("x");
    expect(r.final).toBe("unverified");
    expect(pantalla.ejecutor.mock.calls.filter((c) => c[0].orden?.verbo === "click")).toHaveLength(1);
  });

  it("la última acción no cambió nada en pantalla: «done refused» y otro turno", async () => {
    const quieta = { observar: (): ObservacionSesion => ({ ancho: 800, alto: 600, firma: "igual", elementos: [] }) };
    const plan = crearPlanificadorFalso([["click 10 10", "done"], ["done"]]);
    const verificarHecho = vi.fn(async () => 0.9);
    const r = await base({ planificador: plan, observar: quieta.observar, ejecutor: async () => ({ ok: true }), verificarHecho }).iniciar("x");
    expect(plan.llamadas[1].contexto).toMatch(/your last action changed nothing on screen/);
    expect(r.final).toBe("done");
  });

  it("step_done por encima del umbral: done", async () => {
    const pantalla = viva();
    const r = await base({ planificador: crearPlanificadorFalso([["click 10 10", "done"]]), observar: pantalla.observar, ejecutor: pantalla.ejecutor, verificarHecho: async () => true }).iniciar("x");
    expect(r.final).toBe("done");
  });
});

// ── BAJA ──────────────────────────────────────────────────────────────────────

describe("BAJA · anotar solo lo que corre, decisor caído y racha en modo guía", () => {
  it("BAJA-1 (P8): con `anotarAlEvaluar: false`, evaluar no deja teclas retenidas ni texto; anotar sí", async () => {
    const c = crearCompuerta({ enVivo: false, anotarAlEvaluar: false });
    const ctx = { modo: "conducir" as const, nivelDestino: "controlar" as const, foco: null };
    await c.evaluar(acc("hold mouse"), ctx);
    await c.evaluar(acc('type "hola"'), ctx);
    expect([...c.nucleo.retenidas]).toEqual([]);
    expect(c.nucleo.linea.texto).toBe("");
    c.nucleo.anotar(orden("hold mouse"));
    expect([...c.nucleo.retenidas]).toEqual(["mouse"]);
  });

  it("BAJA-1 en la sesión real: una línea denegada por la persona no deja la tecla retenida", async () => {
    const control = crearControlDirecto({
      modo: "conducir",
      planificador: crearPlanificadorFalso([["hold mouse"], ["done"]]),
      decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: true, planViejo: false, riesgo: 0.95 }),
      ejecutor: async () => ({ ok: true }),
      confirmar: async () => false,
      bloqueos: crearRegistroBloqueos(),
      reloj: reloj(),
      cuadro: { ancho: 800, alto: 600 },
    });
    await control.ejecutar("x");
    expect([...(control.compuerta?.nucleo.retenidas ?? [])]).toEqual([]);
  });

  it("BAJA-3 (P7b): un decisor que lanza no tumba la sesión; la compuerta usa su respaldo local", async () => {
    const ejecutor = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const lanza: DecisorFn = async () => {
      throw new Error("bitnet caído");
    };
    const c = crearControlDirecto({ modo: "conducir", planificador: crearPlanificadorFalso([["scroll 10 10 0 100"], ["done"]]), decisor: lanza, ejecutor, bloqueos: crearRegistroBloqueos(), reloj: reloj(), cuadro: { ancho: 800, alto: 600 } });
    const r = await c.ejecutar("x");
    expect(r.final).not.toBe("error");
    expect(ejecutor.mock.calls.map((x) => x[0].orden?.raw)).toContain("scroll 10 10 0 100");
  });

  it("BAJA-4: en modo guía, tres turnos rechazados no cuentan como atascado", async () => {
    const plan = crearPlanificadorFalso([["click 1 1"], ["click 2 2"], ["click 3 3"], ['say "señala aquí"']]);
    const r = await new SesionControl({ planificador: plan, decisor: tranquilo, compuerta: async (_a, c) => ({ ejecutar: false, modo: c.modo, requiereConfirmacion: false, veredicto: "denegar", motivo: "guía" }), ejecutor: async () => ({ ok: true }), modo: "guia", nivelDestino: "controlar", cuadro: { ancho: 800, alto: 600 }, bloqueos: crearRegistroBloqueos(), reloj: reloj() }).iniciar("x");
    expect(r.final).not.toBe("stuck");
  });
});
