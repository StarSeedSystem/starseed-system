// @vitest-environment jsdom
/**
 * FFL1222B · La conversación en vivo del orbe: turnos, hablar encima, eco, «para», externo y silencio.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar). Vectores escritos desde el
 * encargo: falta cotejarlos con `tests/test_live_duplex.py`. Reloj falso, sin red ni micrófono.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearRegistroBloqueos } from "../bloqueo-agente";
import { crearLive, vozDeSiempre, type DepsLive, type EventoLive, type LiveExterno, type OidoLive, type SesionExterna } from "../live";
import { crearHerramientasLive, ERROR_LIVE, type ResultadoLive } from "../live-herramientas";
import { ajustesPorDefecto } from "../perfil";
import type { ResultadoSesion } from "../sesion";
import { focoDom } from "../tabla-elementos";
import { AlmacenTareas } from "../tareas";

const BLOQUE_MS = 30;
beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

/** Un bloque de 30 ms con ese nivel (dBFS). */
const bloque = (db: number) => new Float32Array(480).fill(10 ** (db / 20));
const pasar = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const sesion = (final: string) => ({ final, plan: [] }) as unknown as ResultadoSesion;

/** Live con todo falso. `turnos`: lo que escribe el planificador en cada vuelta. La voz suena hasta `callar` o `acabaVoz`. */
function montar(turnos: string[] = [], extra: Partial<DepsLive> = {}) {
  let a!: Parameters<OidoLive["abrir"]>[0];
  let finVoz: (() => void) | null = null;
  const pista = { soltar: vi.fn() };
  const oido = { abrir: vi.fn(async (x: typeof a) => { a = x; return pista; }) };
  const dichas: string[] = [];
  const voz = {
    hablar: vi.fn((t: string, alSonar: () => void) => { dichas.push(t); alSonar(); return new Promise<boolean>((r) => { finVoz = () => r(true); }); }),
    callar: vi.fn(),
  };
  const contextos: string[] = [];
  const planificador = {
    turno: vi.fn(async function* (e: { contexto: string }) { contextos.push(e.contexto); yield turnos.shift() ?? "Vale\n"; }),
  };
  const resultado = { pendiente: null } as unknown as ResultadoSesion;
  const control = { ejecutar: vi.fn(async () => sesion("done")), confirmar: vi.fn(async () => sesion("done")), detener: vi.fn(), resultado };
  const llamar = vi.fn(async (n: string, x: unknown): Promise<ResultadoLive> => (n === "task" && (x as { op: string }).op === "status" ? { ok: true, running: false } : { ok: true, done: 1 }));
  const herramientas = { llamar, parar: vi.fn(), nuevaPeticion: vi.fn(), control };
  const juicio = { decidir: vi.fn(async () => ({ respuestas: {}, cadena: [], ms: 0 })) };
  const eventos: EventoLive[] = [];
  const live = crearLive({ oido, voz, juicio, planificador, herramientas, ajustes: ajustesPorDefecto, avisar: (e) => eventos.push(e), ...extra });
  return {
    live, oido, pista, voz, dichas, contextos, planificador, control, llamar, herramientas, juicio, eventos,
    estados: () => eventos.flatMap((e) => (e.tipo === "estado" ? [e.estado] : [])),
    avisos: () => eventos.flatMap((e) => (e.tipo === "aviso" ? [e.texto] : [])),
    acabaVoz: async () => { finVoz?.(); await pasar(); },
    decir: async (texto: string, esFinal = true) => { a.texto({ texto, confianza: 0.9, timestamp: Date.now(), esFinal }); await pasar(); },
    /** Manda bloques de ese nivel hasta que la voz calle; devuelve los ms que tardó, o `null`. */
    sonar: async (db: number, ms: number) => {
      const antes = voz.callar.mock.calls.length;
      for (let t = BLOQUE_MS; t <= ms; t += BLOQUE_MS) {
        await pasar(BLOQUE_MS);
        a.audio(bloque(db), 16_000);
        if (voz.callar.mock.calls.length > antes) return t;
      }
      return null;
    },
  };
}
const act = (linea: string) => `${JSON.stringify({ tool: "act", args: { lines: [linea] } })}\n`;

describe("un turno en este aparato", () => {
  it("escucha, piensa, actúa por las herramientas, habla y vuelve a escuchar", async () => {
    const m = montar([act('click @"Archivar"'), "Ya está archivado\n"]);
    expect(m.live.estado).toBe("cerrado");
    expect(await m.live.iniciar()).toBe(true);
    await m.decir("archiva esta nota");
    expect(m.herramientas.nuevaPeticion).toHaveBeenCalledWith("archiva esta nota");
    expect(m.llamar).toHaveBeenCalledWith("act", { lines: ['click @"Archivar"'] });
    expect(m.contextos[1]).toContain('Tool act: {"ok":true,"done":1}');
    expect(m.dichas).toEqual(["Ya está archivado"]);
    await m.acabaVoz();
    expect(m.estados()).toEqual(["escuchando", "pensando", "actuando", "pensando", "hablando", "escuchando"]);
    expect(m.eventos).toContainEqual({ tipo: "actividad", herramienta: "act", ok: true });
    expect(m.eventos).toContainEqual({ tipo: "texto", quien: "astraura", texto: "Ya está archivado", final: true });
  });

  it("sin micrófono no se da por abierto, y lo dice", async () => {
    const m = montar([], { oido: { abrir: async () => null } });
    expect(await m.live.iniciar()).toBe(false);
    expect(m.live.estado).toBe("cerrado");
    expect(m.avisos().join()).toMatch(/micrófono/);
  });

  it("lo que no es para Astraura no llega al planificador ni a las herramientas", async () => {
    const m = montar([], { juicio: { decidir: async () => ({ respuestas: { addressed_to_agent: { estado: "ok", respuesta: { nombre: "addressed_to_agent", tipo: "predicate", probabilidad: 0.05, motor: "laya", ms: 1 } } }, cadena: [], ms: 1 }) } });
    await m.live.iniciar();
    await m.decir("luego te llamo, mamá");
    expect(m.planificador.turno).not.toHaveBeenCalled();
    expect(m.herramientas.nuevaPeticion).not.toHaveBeenCalled();
    expect(m.live.estado).toBe("escuchando");
  });

  it("un reflejo («baja») va por la sesión sin modelo, una sola vez, ya con el parcial", async () => {
    const m = montar();
    await m.live.iniciar();
    await m.decir("baja", false);
    expect(m.control.ejecutar.mock.calls).toEqual([["baja"]]);
    await m.decir("baja");
    expect(m.control.ejecutar).toHaveBeenCalledTimes(1);
    expect(m.planificador.turno).not.toHaveBeenCalled();
    await m.decir("baja", false);
    await m.decir("sube");
    expect(m.control.detener).toHaveBeenCalledTimes(1);
    expect(m.control.ejecutar).toHaveBeenLastCalledWith("sube");
  });

  it("si una herramienta falla, lo que iba detrás en ese turno no corre", async () => {
    const m = montar([act('click @"A"') + act('click @"B"'), "No lo encuentro\n"]);
    m.llamar.mockResolvedValueOnce({ ok: false, error: "target not usable" });
    await m.live.iniciar();
    await m.decir("archiva esta nota");
    expect(m.llamar).toHaveBeenCalledTimes(1);
    expect(m.dichas).toEqual(["No lo encuentro"]);
  });

  it("sin modelo que conteste, lo dice y sigue escuchando", async () => {
    const m = montar([], { planificador: { turno: async function* () { /* nadie contestó */ } } });
    await m.live.iniciar();
    await m.decir("qué hora es");
    expect(m.dichas).toEqual([expect.stringMatching(/No he podido contestar/)]);
    await m.acabaVoz();
    expect(m.live.estado).toBe("escuchando");
  });
});

describe("hablar encima", () => {
  /** Astraura ya está hablando: dos frases, la segunda aún por decir. */
  async function hablando() {
    const m = montar(["Tienes tres notas sin leer de esta semana\nLa primera es de ayer\n"]);
    await m.live.iniciar();
    await m.decir("qué tengo pendiente");
    expect(m.live.estado).toBe("hablando");
    return m;
  }

  it("una voz cercana corta en menos de 200 ms y lo que faltaba no se dice", async () => {
    const m = await hablando();
    expect(await m.sonar(-60, 600)).toBeNull(); // silencio
    const tardo = await m.sonar(-20, 600);
    expect(tardo).not.toBeNull();
    expect(tardo!).toBeLessThan(200);
    expect(m.live.estado).toBe("escuchando");
    await m.acabaVoz();
    expect(m.dichas).toHaveLength(1);
    expect(m.herramientas.parar).not.toHaveBeenCalled(); // callar no es parar
  });

  it("también si la persona empieza a la vez que Astraura", async () => {
    const tardo = await (await hablando()).sonar(-14, 600);
    expect(tardo).not.toBeNull();
    expect(tardo!).toBeLessThan(200);
  });

  it("el eco propio no corta: ni su nivel en el micrófono ni sus palabras", async () => {
    const m = await hablando();
    expect(await m.sonar(-27, 3_000)).toBeNull(); // por encima del umbral de fábrica (-30), pero medido como eco
    await m.decir("tienes tres notas sin leer", false);
    await m.decir("esta semana");
    expect(m.voz.callar).not.toHaveBeenCalled();
    expect(m.live.estado).toBe("hablando");
    expect(await m.sonar(-14, 600)).not.toBeNull(); // y la persona sigue pudiendo cortar
  });

  it("la cola del eco que llega al callar no abre un turno; una respuesta corta sí", async () => {
    const m = montar(["¿Archivo o publico?\n", "Hecho\n"]);
    await m.live.iniciar();
    await m.decir("qué hago con la nota");
    await m.acabaVoz();
    await pasar(500);
    await m.decir("archivo o publico");
    expect(m.planificador.turno).toHaveBeenCalledTimes(1);
    await m.decir("archivo");
    expect(m.planificador.turno).toHaveBeenCalledTimes(2);
  });

  it("si el oído solo da texto, unas palabras de la persona también cortan, y su frase es el turno nuevo", async () => {
    const m = await hablando();
    await m.decir("mejor léeme", false);
    expect(m.voz.callar).toHaveBeenCalledTimes(1);
    await m.decir("mejor léeme la última");
    expect(m.contextos.at(-1)).toMatch(/User: mejor léeme la última$/);
  });
});

describe("«para»", () => {
  it("en mitad de una acción la para y calla; aunque la acción no vuelva, se puede seguir", async () => {
    const m = montar([`${act('click @"A"')}${act('click @"B"')}Listo\n`, "Dime\n"]);
    let volver!: (r: ResultadoLive) => void;
    m.llamar.mockImplementationOnce(() => new Promise((r) => { volver = r; }));
    await m.live.iniciar();
    await m.decir("archiva las dos");
    expect(m.live.estado).toBe("actuando");
    await m.decir("¡Para!", false); // basta el parcial
    expect(m.herramientas.parar).toHaveBeenCalledTimes(1);
    expect(m.voz.callar).toHaveBeenCalled();
    expect(m.live.estado).toBe("escuchando");
    await m.decir("oye, una pregunta");
    expect(m.dichas).toEqual(["Dime"]);
    volver({ ok: true, done: 1 });
    await pasar();
    expect(m.llamar).toHaveBeenCalledTimes(1);
    expect(m.dichas).toEqual(["Dime"]);
  });

  it("corta la voz aunque ella misma diga esa palabra; «para qué sirve» no para nada", async () => {
    const m = montar(["Para publicar, pulsa el botón\n"]);
    await m.live.iniciar();
    await m.decir("para", false); // en reposo se espera a la frase entera
    await m.decir("para qué sirve esto");
    expect(m.herramientas.parar).not.toHaveBeenCalled();
    expect(m.live.estado).toBe("hablando");
    await m.decir("para");
    expect(m.herramientas.parar).toHaveBeenCalledTimes(1);
    expect(m.voz.callar).toHaveBeenCalled();
  });
});

describe("la confirmación la da la persona", () => {
  async function pendiente() {
    const m = montar([act('click @"Publicar"')]);
    m.llamar.mockImplementationOnce(async () => { m.control.resultado.pendiente = { motivo: "confirmacion" } as never; return { ok: false, error: ERROR_LIVE.confirmar }; });
    await m.live.iniciar();
    await m.decir("pulsa Publicar");
    expect(m.dichas).toEqual([expect.stringMatching(/permiso/)]);
    return m;
  }

  it("un «sí» que se oye mientras Astraura habla no vale; al acabar la pregunta, sí", async () => {
    const m = await pendiente();
    await m.decir("sí");
    expect(m.control.confirmar).not.toHaveBeenCalled();
    const n = await pendiente();
    await n.acabaVoz();
    await n.decir("sí", false);
    expect(n.control.confirmar).not.toHaveBeenCalled(); // puede seguir: «sí, pero espera»
    await n.decir("sí");
    expect(n.control.confirmar.mock.calls).toEqual([[true]]);
    expect(n.dichas.at(-1)).toBe("Hecho.");
  });

  it("«no» la rechaza y el planificador no vuelve a intentarlo", async () => {
    const m = await pendiente();
    await m.acabaVoz();
    await m.decir("no");
    expect(m.control.confirmar.mock.calls).toEqual([[false]]);
    expect(m.planificador.turno).toHaveBeenCalledTimes(1);
  });
});

describe("con las herramientas y la compuerta de verdad", () => {
  const rect = HTMLElement.prototype.getBoundingClientRect;
  beforeEach(() => {
    HTMLElement.prototype.getBoundingClientRect = () => ({ x: 300, y: 100, left: 300, top: 100, width: 80, height: 30, right: 380, bottom: 130, toJSON: () => ({}) });
    document.body.innerHTML = "<button>Publicar</button>";
  });
  afterEach(() => { HTMLElement.prototype.getBoundingClientRect = rect; document.body.innerHTML = ""; });

  async function publicar(modo: "conducir" | "ensayo") {
    const salidas: string[] = [];
    const herramientas = crearHerramientasLive({
      mostrar: () => {}, ajustes: ajustesPorDefecto, tareas: new AlmacenTareas(),
      control: {
        modo, bloqueos: crearRegistroBloqueos(), cuadro: { ancho: innerWidth, alto: innerHeight },
        decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 }),
        ejecutor: async (a) => { if (a.tipo !== "done") salidas.push(a.orden?.raw ?? a.tipo); return { ok: true }; },
        observar: () => {
          const infos = herramientas.control.ejecutor.publicarTabla().dom.entradas.map((e) => e.info);
          return { ancho: innerWidth, alto: innerHeight, infos, foco: focoDom().info, firma: JSON.stringify(infos) };
        },
      },
    });
    const m = montar([act('click @"Publicar"'), "Solo lo he ensayado\n"], { herramientas });
    await m.live.iniciar();
    await m.decir("pulsa Publicar");
    await pasar(50);
    return { ...m, salidas };
  }

  it("«pulsa Publicar» encuentra el botón, pregunta y solo lo pulsa tras el «sí»", async () => {
    const m = await publicar("conducir");
    expect(m.dichas).toEqual([expect.stringMatching(/permiso/)]);
    expect(m.salidas).toEqual([]);
    await m.acabaVoz();
    await m.decir("sí");
    await pasar(50);
    expect(m.salidas).toEqual(["click 340 115"]);
    expect(m.dichas.at(-1)).toBe("Hecho.");
  });

  it("con un «no» no se pulsa, y lo dice", async () => {
    const m = await publicar("conducir");
    await m.acabaVoz();
    await m.decir("no");
    await pasar(50);
    expect(m.salidas).toEqual([]);
    expect(m.dichas.at(-1)).toBe("Vale, no lo hago.");
  });

  it("en ensayo no se da nada por hecho", async () => {
    const m = await publicar("ensayo");
    expect(m.contextos[1]).toContain('"simulated":true');
    await m.acabaVoz();
    await m.decir("baja");
    await pasar(50);
    expect(m.salidas).toEqual([]);
    expect(m.dichas.at(-1)).toMatch(/ensayo/);
  });
});

describe("Live de otra empresa", () => {
  const EMPRESA = "live:empresa";
  function conExterno(o: { encendido?: boolean; aceptados?: string[]; soloLocal?: boolean; falla?: boolean }) {
    const a = ajustesPorDefecto();
    a.voz.soloLocal = o.soloLocal ?? false;
    a.consentimiento.receptores = o.aceptados ?? [];
    let puertas!: Parameters<LiveExterno["abrir"]>[0];
    const ses = { audio: vi.fn(), callar: vi.fn(), soltar: vi.fn() } satisfies SesionExterna;
    const abrir = vi.fn(async (p: typeof puertas) => { puertas = p; if (o.falla) throw new Error("sin red"); return ses; });
    const m = montar(["Aquí sigo\n"], { externo: { receptor: EMPRESA, nombre: "Empresa", abrir }, ajustes: () => ({ ...a, live: { externo: o.encendido === false ? null : EMPRESA } }) });
    return { ...m, a, ses, abrir, puertas: () => puertas };
  }

  it.each([
    ["sin aceptar a nadie", {}],
    ["con «externos» en general, pero no esa empresa", { aceptados: ["externos-gratis", "externos-pago"] }],
    ["con «voz solo local»", { aceptados: [EMPRESA], soloLocal: true }],
    ["aceptada, pero sin encenderlo a mano", { aceptados: [EMPRESA], encendido: false }],
  ])("%s, nunca se llama y contesta este aparato", async (_n, o) => {
    const m = conExterno(o);
    expect(await m.live.iniciar()).toBe(true);
    await m.sonar(-20, 90);
    await m.decir("qué hora es");
    expect(m.abrir).not.toHaveBeenCalled();
    expect(m.live.motor).toBe("local");
    expect(m.dichas).toEqual(["Aquí sigo"]);
  });

  it("con permiso recibe la voz y usa las mismas herramientas; hablar encima y «para» lo callan", async () => {
    const m = conExterno({ aceptados: [EMPRESA] });
    await m.live.iniciar();
    await pasar();
    expect(m.live.motor).toBe(EMPRESA);
    await m.decir("pulsa Publicar");
    expect(m.herramientas.nuevaPeticion).toHaveBeenCalledWith("pulsa Publicar");
    expect(m.planificador.turno).not.toHaveBeenCalled();
    await m.puertas().llamar("find", { target: "Publicar" });
    expect(m.llamar).toHaveBeenCalledWith("find", { target: "Publicar" });
    m.puertas().alEstado("hablando");
    await m.sonar(-14, 600);
    expect(m.ses.audio).toHaveBeenCalled();
    expect(m.ses.callar).toHaveBeenCalledTimes(1);
    await m.decir("para");
    expect(m.ses.callar).toHaveBeenCalledTimes(2);
    expect(m.herramientas.parar).toHaveBeenCalledTimes(1);
  });

  it("si no abre o se cae, lo dice y sigue en este aparato", async () => {
    const m = conExterno({ aceptados: [EMPRESA], falla: true });
    await m.live.iniciar();
    await pasar();
    expect(m.dichas).toEqual(["Empresa no responde. Sigo en este aparato."]);
    const n = conExterno({ aceptados: [EMPRESA] });
    await n.live.iniciar();
    await pasar();
    n.puertas().alCaer();
    await pasar();
    expect(n.ses.soltar).toHaveBeenCalledTimes(1);
    expect(n.live.motor).toBe("local");
    expect(n.avisos()).toEqual(["Empresa no responde. Sigo en este aparato."]);
    await n.acabaVoz();
    await n.decir("qué hora es");
    expect(n.dichas.at(-1)).toBe("Aquí sigo");
    expect((await n.puertas().llamar("act", { lines: ["wait 1"] })).ok).toBe(false); // la que cayó ya no actúa
  });

  it("retirar el permiso a mitad corta el envío de audio", async () => {
    const m = conExterno({ aceptados: [EMPRESA] });
    await m.live.iniciar();
    await pasar();
    await m.sonar(-60, 60);
    m.a.consentimiento.receptores = [];
    await m.sonar(-60, 1_500);
    const enviados = m.ses.audio.mock.calls.length;
    expect(m.ses.soltar).toHaveBeenCalledTimes(1);
    await m.sonar(-60, 300);
    expect(m.ses.audio.mock.calls.length).toBe(enviados);
  });
});

describe("silencio, pausa y cierre", () => {
  const con = (silencioSegundos: number) => ({ ajustes: () => ({ ...ajustesPorDefecto(), live: { silencioSegundos } }) });

  it("se cierra solo tras el silencio configurado, lo dice y suelta el micrófono", async () => {
    const m = montar([], con(20));
    await m.live.iniciar();
    await pasar(19_000);
    await m.sonar(-20, 1_500); // está hablando, aunque el oído aún no haya dado texto
    await pasar(19_000);
    expect(m.live.estado).toBe("escuchando");
    await pasar(1_000);
    expect(m.live.estado).toBe("cerrado");
    expect(m.pista.soltar).toHaveBeenCalledTimes(1);
    expect(m.avisos().join()).toMatch(/micrófono está apagado/);
    await m.decir("hola"); // lo que llegue tarde ya no cuenta
    expect(m.planificador.turno).not.toHaveBeenCalled();
  });

  it("hablar o tener un encargo en marcha no es silencio", async () => {
    const m = montar(["Una respuesta larga\n"], con(5));
    await m.live.iniciar();
    await m.decir("cuéntame algo");
    await pasar(20_000);
    expect(m.live.estado).toBe("hablando");
    await m.acabaVoz();
    m.llamar.mockResolvedValueOnce({ ok: true, running: true });
    await pasar(5_000);
    expect(m.live.estado).toBe("escuchando");
    await pasar(5_000);
    expect(m.live.estado).toBe("cerrado");
  });

  it("un planificador que no vuelve no deja el micrófono abierto para siempre", async () => {
    const m = montar([], { planificador: { turno: async function* () { await new Promise(() => {}); } } });
    await m.live.iniciar();
    await m.decir("qué hora es");
    await pasar(120_000);
    expect(m.live.estado).toBe("escuchando");
    await pasar(60_000);
    expect(m.pista.soltar).toHaveBeenCalledTimes(1);
  });

  it("si se cierra mientras se abre el micrófono, se suelta al llegar", async () => {
    let llega!: (p: { soltar(): void }) => void;
    const soltar = vi.fn();
    const m = montar([], { oido: { abrir: () => new Promise((r) => { llega = r; }) } });
    const abriendo = m.live.iniciar();
    await pasar();
    m.live.cerrar();
    llega({ soltar });
    expect(await abriendo).toBe(false);
    expect(soltar).toHaveBeenCalledTimes(1);
    expect(m.live.estado).toBe("cerrado");
  });

  it("en pausa suelta el micrófono y para lo que corra; al reanudar recuerda el hilo", async () => {
    const m = montar(["Tienes tres\n", "La de ayer\n"]);
    await m.live.iniciar();
    await m.decir("cuántas notas tengo");
    m.live.pausar();
    expect(m.live.estado).toBe("en-pausa");
    expect(m.pista.soltar).toHaveBeenCalledTimes(1);
    expect(m.herramientas.parar).toHaveBeenCalledTimes(1);
    expect(await m.live.iniciar()).toBe(true);
    await m.decir("cuál es la última");
    expect(m.contextos[1]).toBe("User: cuántas notas tengo\nAstraura: Tienes tres\nUser: cuál es la última");
  });
});

describe("la voz de siempre", () => {
  it("avisa al sonar y acaba cuando deja de sonar; sin motor de voz, Live contesta por escrito", async () => {
    let fin!: () => void;
    const alSonar = vi.fn();
    const acabo = vi.fn();
    const ajustesVoz = () => ajustesPorDefecto().voz; // «hablar respuestas» apagado: encender Live ya lo pide
    void vozDeSiempre(ajustesVoz, async (_t, o) => { o?.onStart?.(); fin = () => o?.onEnd?.(); return true; }).hablar("Hola", alSonar).then(acabo);
    await vi.waitFor(() => expect(alSonar).toHaveBeenCalledTimes(1));
    expect(acabo).not.toHaveBeenCalled();
    fin();
    await vi.waitFor(() => expect(acabo).toHaveBeenCalledWith(true));

    const m = montar([], { voz: { hablar: async () => false, callar: () => {} } });
    await m.live.iniciar();
    await m.decir("qué hora es");
    expect(m.avisos()).toEqual([expect.stringMatching(/por escrito/)]);
    expect(m.eventos).toContainEqual({ tipo: "texto", quien: "astraura", texto: "Vale", final: true });
    expect(m.live.estado).toBe("escuchando");
  });
});
