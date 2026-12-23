/**
 * FFP1222B · sesión del protocolo: prueba de propietario, reconexión y cola (FF-WS-05, 09..12, FF-SIS-01, 02, 05, 08).
 * Casos de `test_owner_token.py`, `SeenCommandsTests.swift` y `CompanionNoticeTests.swift`.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { crearSesionProtocolo, type ManejadoresEnlace, type OpcionesSesionProtocolo, type RolSesion } from "@/lib/control-directo/protocolo-sesion";

const otroDe = (r: RolSesion): RolSesion => (r === "controlador" ? "receptor" : "controlador");
const claveNueva = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
/** Deja acabar las firmas (WebCrypto) y las promesas pendientes, sin esperar tiempo de reloj. */
async function asentar() {
  for (let i = 0; i < 40; i++) {
    await crypto.subtle.digest("SHA-256", new Uint8Array(1));
    await new Promise((r) => setImmediate(r));
  }
}
function relojFalso() {
  let ahora = 1_000, tareas: Array<{ en: number; fn: () => void }> = [];
  return {
    ahora: () => ahora,
    esperar(fn: () => void, ms: number) { const t = { en: ahora + ms, fn }; tareas.push(t); return () => { tareas = tareas.filter((x) => x !== t); }; },
    avanzar(ms: number) {
      ahora += ms;
      for (const t of tareas.filter((x) => x.en <= ahora)) { tareas = tareas.filter((x) => x !== t); t.fn(); }
    },
  };
}
function montar(extra: { controlador?: Partial<OpcionesSesionProtocolo>; receptor?: Partial<OpcionesSesionProtocolo> } = {}) {
  const reloj = relojFalso(), clave = claveNueva();
  const red = { viva: true, conexiones: [] as number[], tramas: [] as Array<{ de: RolSesion; texto: string }>, perder: (_: RolSesion, _t: string) => false };
  const m: Partial<Record<RolSesion, ManejadoresEnlace>> = {};
  const rechazos: Record<RolSesion, string[]> = { controlador: [], receptor: [] };
  const hechas: unknown[] = [], paradas: string[] = [];
  const lado = (rol: RolSesion) => crearSesionProtocolo({
    rol, sesion: "s-1", clave, reloj, alRechazar: (r) => rechazos[rol].push(r),
    alPedir: (x) => { hechas.push(x); return { eco: x }; }, alDetener: (x) => paradas.push(x),
    transporte: {
      conectar(manejadores) {
        if (rol === "controlador") red.conexiones.push(reloj.ahora());
        if (!red.viva) throw new Error("sin red");
        m[rol] = manejadores; queueMicrotask(manejadores.alAbrir);
        return { cerrar() {}, enviar(texto) { red.tramas.push({ de: rol, texto }); if (!red.perder(rol, texto)) m[otroDe(rol)]?.alMensaje(texto); } };
      },
    },
    ...extra[rol],
  });
  const c = lado("controlador"), r = lado("receptor");
  return {
    reloj, red, rechazos, hechas, paradas, c, r, clave,
    async unir() { r.conectar(); c.conectar(); await asentar(); },
    inyectar: (a: RolSesion, texto: string) => m[a]?.alMensaje(texto),
    cortar() { m.controlador?.alCerrar(); m.receptor?.alCerrar(); },
    datos: (de: RolSesion) => red.tramas.filter((t) => t.de === de && JSON.parse(t.texto).t === "datos").map((t) => t.texto),
  };
}
const cuerpo = (texto: string) => JSON.parse(JSON.parse(texto).cuerpo);
/** `alPedir` que se queda en marcha hasta que se le suelta. */
function lenta() {
  const vistos: unknown[] = [], cortes: AbortSignal[] = [], soltar: Array<() => void> = [];
  return { vistos, cortes, soltar, alPedir: (x: unknown, s: AbortSignal) => { vistos.push(x); cortes.push(s); return new Promise<void>((f) => soltar.push(f)); } };
}

describe("prueba de propietario", () => {
  it("los dos lados se comprueban, intercambian capacidades y la clave no viaja", async () => {
    const t = montar({ controlador: { capacidades: { plataforma: "web" } }, receptor: { capacidades: { plataforma: "macos", captura: true } } });
    await t.unir();
    expect([t.c.estado, t.r.estado]).toEqual(["lista", "lista"]);
    expect(t.c.capacidadesDelOtro).toEqual({ plataforma: "macos", captura: true });
    expect(t.r.capacidadesDelOtro).toEqual({ plataforma: "web" });
    const crear = { tipo: "session.create", modo: "ensayo" }, texto = { tipo: "input.text.append", texto: "baja" };
    expect(await Promise.all([t.c.pedir(crear), t.c.pedir(texto)])).toMatchObject([{ estado: "hecha", valor: { eco: crear } }, { estado: "hecha", valor: { eco: texto } }]);
    expect(t.red.tramas.some((x) => x.texto.includes(t.clave))).toBe(false);
    expect(t.rechazos).toEqual({ controlador: [], receptor: [] });
  });
  it("con otra clave no hay sesión y no sale ninguna orden", async () => {
    const t = montar({ controlador: { clave: claveNueva() } });
    await t.unir();
    void t.c.pedir({ linea: "click 1 1" });
    await asentar();
    expect(t.r.estado).toBe("comprobando");
    expect(t.rechazos.receptor).toContain("prueba_invalida");
    expect(t.rechazos.controlador).toContain("prueba_invalida");
    expect(t.datos("controlador")).toEqual([]);
    expect(t.c.capacidadesDelOtro).toBeNull();
  });
  it("una orden sin prueba previa y la prueba propia devuelta se rechazan", async () => {
    const t = montar();
    t.r.conectar(); await asentar();
    t.inyectar("receptor", JSON.stringify({ t: "datos", sesion: "s-1", n: 1, cuerpo: "{}", firma: "0".repeat(64) }));
    t.inyectar("receptor", JSON.stringify({ t: "reto", sesion: "s-1", reto: "a".repeat(64) }));
    await asentar();
    const suya = t.red.tramas.find((x) => JSON.parse(x.texto).t === "prueba")!;
    t.inyectar("receptor", suya.texto);
    t.inyectar("receptor", "no es json");
    await asentar();
    expect(t.rechazos.receptor).toEqual(["sin_prueba", "prueba_invalida", "ilegible"]);
    expect(t.hechas).toEqual([]);
  });
  it("una clave corta no se acepta", () => {
    expect(() => montar({ controlador: { clave: "corta" } })).toThrow(/32 bytes/);
  });
  it("si nadie contesta a la prueba en 10 s, se reintenta", async () => {
    const t = montar();
    t.c.conectar(); await asentar();
    t.reloj.avanzar(9_999); expect(t.c.estado).toBe("comprobando");
    t.reloj.avanzar(1); expect(t.c.estado).toBe("reintentando");
  });
});

describe("mensajes repetidos, ajenos o cambiados", () => {
  it("cada uno se rechaza con su motivo y no se ejecuta nada", async () => {
    const t = montar();
    await t.unir();
    await t.c.pedir("una");
    const [buena] = t.datos("controlador"), trama = JSON.parse(buena);
    const prueba = t.red.tramas.find((x) => x.de === "controlador" && JSON.parse(x.texto).t === "prueba")!.texto;
    t.inyectar("receptor", buena);
    t.inyectar("receptor", JSON.stringify({ ...trama, sesion: "s-2" }));
    t.inyectar("receptor", JSON.stringify({ ...trama, n: 9 }));
    t.inyectar("receptor", JSON.stringify({ ...trama, n: 9, cuerpo: trama.cuerpo.replace("una", "dos") }));
    t.inyectar("controlador", buena); // el sentido también va firmado
    t.inyectar("receptor", prueba); // repetir la prueba no reinicia la numeración
    t.inyectar("receptor", buena);
    await asentar();
    expect(t.rechazos.receptor).toEqual(["repetido", "otra_sesion", "firma_invalida", "firma_invalida", "prueba_invalida", "repetido"]);
    expect(t.rechazos.controlador).toEqual(["firma_invalida"]);
    expect(t.hechas).toEqual(["una"]);
  });
  it("la prueba de otra sesión con la misma clave no vale aunque se le cambie el nombre", async () => {
    const t = montar(), u = montar({ controlador: { clave: t.clave, sesion: "s-2" }, receptor: { clave: t.clave, sesion: "s-2" } });
    await u.unir();
    t.r.conectar(); await asentar();
    u.inyectar("controlador", JSON.stringify({ ...JSON.parse(t.red.tramas[0].texto), sesion: "s-2" }));
    await asentar();
    const contestada = JSON.parse(u.red.tramas.at(-1)!.texto);
    expect(contestada.t).toBe("prueba");
    t.inyectar("receptor", JSON.stringify({ ...contestada, sesion: "s-1" }));
    await asentar();
    expect(t.rechazos.receptor).toEqual(["prueba_invalida"]);
    expect(t.r.estado).toBe("comprobando");
  });
});

describe("reconexión y cola", () => {
  it("reintenta a 0,5/1/2/4/8 s exactos y después se rinde sin dar nada por hecho", async () => {
    const t = montar();
    await t.unir();
    t.red.viva = false; t.red.conexiones.length = 0;
    const inicio = t.reloj.ahora();
    t.cortar();
    const p = t.c.pedir("x");
    for (const ms of [500, 1000, 2000, 4000, 8000]) {
      const antes = t.red.conexiones.length;
      t.reloj.avanzar(ms - 1); expect(t.red.conexiones).toHaveLength(antes);
      t.reloj.avanzar(1); expect(t.red.conexiones).toHaveLength(antes + 1);
    }
    expect(t.red.conexiones.map((x) => x - inicio)).toEqual([500, 1500, 3500, 7500, 15500]);
    expect(t.c.estado).toBe("fallida");
    expect((await p).estado).toBe("sin_respuesta");
    expect((await t.c.pedir("y")).estado).toBe("error");
  });
  it("tras volver, la cuenta de reintentos empieza de nuevo", async () => {
    const t = montar();
    await t.unir();
    for (let i = 0; i < 7; i++) { t.cortar(); t.reloj.avanzar(500); await asentar(); expect(t.c.estado).toBe("lista"); }
  });
  it("si se pierde la respuesta, la orden se reenvía con el mismo id y no se hace dos veces", async () => {
    const t = montar();
    await t.unir();
    t.red.perder = (de) => de === "receptor";
    const p = t.c.pedir("pulsa");
    await asentar();
    expect(t.hechas).toEqual(["pulsa"]);
    t.red.perder = () => false;
    t.cortar(); t.reloj.avanzar(500);
    expect(await p).toMatchObject({ estado: "hecha", valor: { eco: "pulsa" } });
    expect(new Set(t.datos("controlador").map((x) => cuerpo(x).id)).size).toBe(1);
    expect(t.datos("controlador")).toHaveLength(2);
    expect(t.hechas).toEqual(["pulsa"]);
  });
  it("una orden que escribe y esperó más de 10 s vuelve caducada; leer o llegar a los 10 s justos, no", async () => {
    const t = montar();
    await t.unir();
    t.cortar(); t.red.viva = false;
    const vieja = t.c.pedir("vieja"), lectura = t.c.pedir("lectura", { escribe: false });
    t.reloj.avanzar(500); t.reloj.avanzar(1000); t.reloj.avanzar(2000); t.red.viva = true;
    const justa = t.c.pedir("justa");
    t.reloj.avanzar(10_000); await asentar();
    expect((await Promise.all([vieja, lectura, justa])).map((x) => x.estado)).toEqual(["caducada", "hecha", "hecha"]);
    expect(t.hechas).toEqual(["lectura", "justa"]);
  });
  it("lo que esperaba en el receptor al caer la conexión no se hace a ciegas", async () => {
    const l = lenta(), t = montar({ receptor: { alPedir: l.alPedir } });
    await t.unir();
    const a = t.c.pedir("a"), b = t.c.pedir("b");
    await asentar();
    t.cortar(); l.soltar[0](); await asentar();
    expect(l.vistos).toEqual(["a"]);
    t.reloj.avanzar(10_001); await asentar();
    expect((await a).estado).toBe("hecha");
    expect((await b).estado).toBe("caducada");
    expect(l.vistos).toEqual(["a"]);
  });
  it("un fallo al ejecutar o un mensaje que no se puede escribir se dicen, no se callan", async () => {
    const t = montar({ receptor: { alPedir: () => { throw new Error("campo seguro"); } } });
    await t.unir();
    expect(await t.c.pedir("x")).toMatchObject({ estado: "error", motivo: "campo seguro" });
    expect((await t.c.pedir({ n: BigInt(1) })).estado).toBe("error");
  });
});

describe("detener y parada de emergencia", () => {
  it("adelanta a lo pendiente: corta lo que está en marcha y descarta el resto", async () => {
    const l = lenta(), paradas: string[] = [], t = montar({ receptor: { alPedir: l.alPedir, alDetener: (m) => paradas.push(m) } });
    await t.unir();
    const antes = [t.c.pedir("a"), t.c.pedir("b")];
    await asentar();
    const enCola = t.c.pedir("c"), parada = t.c.detener("emergencia");
    expect((await Promise.all([...antes, enCola])).map((x) => x.estado)).toEqual(["detenida", "detenida", "detenida"]);
    expect(await parada).toBe(true); // contesta con «a» todavía en marcha
    expect(l.cortes[0].aborted).toBe(true);
    expect(paradas).toEqual(["emergencia"]);
    l.soltar[0](); await asentar();
    expect(l.vistos).toEqual(["a"]);
    expect(t.datos("controlador").map((x) => cuerpo(x).k)).toEqual(["peticion", "peticion", "parada"]);
  });
  it("sin conexión, sale la primera al volver y una sola vez hace efecto", async () => {
    const t = montar();
    await t.unir();
    t.cortar();
    const vieja = t.c.pedir("vieja");
    let confirmada = false;
    const parada = t.c.detener().then((x) => (confirmada = x)), nueva = t.c.pedir("nueva");
    await asentar(); expect(confirmada).toBe(false);
    t.red.perder = (de, x) => de === "receptor" && JSON.parse(x).t === "datos";
    t.reloj.avanzar(500); await asentar();
    expect(t.datos("controlador").map((x) => cuerpo(x).k)).toEqual(["parada", "peticion"]);
    t.red.perder = () => false;
    t.cortar(); t.reloj.avanzar(500);
    expect(await parada).toBe(true);
    expect((await vieja).estado).toBe("detenida");
    expect((await nueva).estado).toBe("hecha");
    expect([t.paradas, t.hechas]).toEqual([["detener"], ["nueva"]]);
  });
  it("cerrar no deja nada esperando ni dice que paró", async () => {
    const t = montar({ receptor: { alPedir: lenta().alPedir } });
    await t.unir();
    const p = t.c.pedir("x");
    t.red.perder = () => true;
    const parada = t.c.detener(), q = t.c.pedir("y");
    t.c.cerrar();
    expect([(await p).estado, await parada, (await q).estado, t.c.estado]).toEqual(["detenida", false, "sin_respuesta", "cerrada"]);
    t.reloj.avanzar(60_000); expect(t.c.estado).toBe("cerrada");
  });
});
