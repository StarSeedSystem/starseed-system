// @vitest-environment jsdom
/**
 * FF1221Nc · FFS1221-08 — Captura propia del control directo (cliente de TypeScript).
 * El lado nativo se simula con un doble que contesta como `control_captura_propia.rs`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearRegistroBloqueos } from "../bloqueo-agente";
import { CapturaPropia, COMANDO_CAPTURA_CUADRO, COMANDO_CAPTURA_INICIAR, COMANDO_CAPTURA_PARAR, guardiaEjecutor, type InvocarFn } from "../captura-propia";
import { crearControlDirecto } from "../crear-control";
import type { LlamadaEntradaPropia } from "../ejecutor";
import { parsearLinea } from "../gramatica";
import {
  CAPTURA_PROPIA_DEFECTO,
  CLAVE_CAPTURA_PROPIA,
  guardarCapturaPropia,
  leerCapturaPropia,
  normalizarCapturaPropia,
  opcionesNativasCaptura,
} from "../perfil";
import type { AccionControl } from "../compuerta";
import { crearPlanificadorFalso, type CompuertaFn, type DecisorFn, type EjecutorFn } from "../sesion";
import { NEVER_SYNCED_KEYS, SYNCED_KEYS } from "../../settings-sync";

beforeEach(() => localStorage.clear());

// ── Doble del lado nativo ─────────────────────────────────────────────────────

interface CuadroFalso {
  id: number;
  cambiado: boolean;
  edad: number;
  contrasenas?: unknown;
  privacidad?: string;
  motivoNegro?: string | null;
  foco?: boolean | null;
}

class NativoFalso {
  puerta = true;
  activa = false;
  retenida = false;
  perdida: string | null = null;
  cuadros: CuadroFalso[] = [];
  llamadas: Array<[string, Record<string, unknown> | undefined]> = [];
  pantallasConocidas = [7];

  meter(c: Partial<CuadroFalso> & { id: number }): void {
    this.cuadros.push({ cambiado: true, edad: 0, ...c });
    this.cuadros = this.cuadros.slice(-8);
  }

  invocar: InvocarFn = async (cmd, args) => {
    this.llamadas.push([cmd, args]);
    if (cmd === COMANDO_CAPTURA_INICIAR) {
      if (!this.puerta) return { ok: false, motivo: "puerta_apagada" };
      const o = (args?.opciones ?? {}) as { pantalla?: number | null };
      if (o.pantalla !== null && o.pantalla !== undefined && !this.pantallasConocidas.includes(o.pantalla)) return { ok: false, motivo: "pantalla_desconocida" };
      this.activa = true;
      return { ok: true, pantalla: { id: 7, nombre: "p", x: 100, y: 0, ancho: 1280, alto: 800, escala: 2, principal: true } };
    }
    if (cmd === COMANDO_CAPTURA_PARAR) {
      this.activa = false;
      this.cuadros = [];
      return { ok: true };
    }
    if (cmd === COMANDO_CAPTURA_CUADRO) {
      if (!this.puerta) return { ok: false, motivo: "puerta_apagada" };
      if (!this.activa) return { ok: false, motivo: "parada" };
      const u = this.cuadros[this.cuadros.length - 1];
      const desde = args?.desde_id as number | null | undefined;
      const estado = { activa: true, retenida: this.retenida, perdida: this.perdida, ultimo_id: u?.id ?? null, edad_ms: u?.edad ?? null, ids: this.cuadros.map((c) => c.id) };
      if (!u || (typeof desde === "number" && u.id <= desde)) return { ok: true, estado, cuadro: null };
      return {
        ok: true,
        estado,
        cuadro: {
          edad_ms: u.edad,
          jpeg: "AAAA",
          meta: {
            id: u.id,
            ancho: 640,
            alto: 400,
            pantalla: 7,
            origen_x: 100,
            origen_y: 0,
            ancho_pt: 1280,
            alto_pt: 800,
            escala: 2,
            cambiado: u.cambiado,
            latido: !u.cambiado,
            diferencia: 3,
            privacidad: u.privacidad ?? "completa",
            motivo_negro: u.motivoNegro ?? null,
            contrasenas_tapadas: "contrasenas" in u ? u.contrasenas : true,
            campos_tapados: 0,
            ...("foco" in u ? { foco_contrasena: u.foco } : {}),
          },
        },
      };
    }
    return { ok: false, motivo: "comando" };
  };
}

function reloj(inicio = 1000) {
  const r = { t: inicio, ahora: () => r.t };
  return r;
}

// ── Ajustes (FF-CFG-04..10) ───────────────────────────────────────────────────

describe("ajustes de captura propia", () => {
  it("tienen los valores de Freefall por defecto", () => {
    const a = normalizarCapturaPropia(undefined);
    expect(a).toEqual({ ...CAPTURA_PROPIA_DEFECTO, appsExcluidas: [] });
    expect([a.lado, a.fps, a.calidad, a.umbralCambio, a.latidoMs, a.anillo, a.pantalla]).toEqual([1280, 4, 70, 1.5, 2000, 8, null]);
  });

  it("se acotan como en el lado nativo y lo que no vale vuelve al defecto", () => {
    const a = normalizarCapturaPropia({ lado: 99999, fps: 0.1, calidad: 1, umbralCambio: -2, latidoMs: 5, anillo: 99, pantalla: -1, vigenciaMs: 10, appsExcluidas: ["1Password", "", 3, "1Password", "a\u0000b"], soloApp: "  " });
    expect([a.lado, a.fps, a.calidad, a.umbralCambio, a.latidoMs, a.anillo, a.pantalla]).toEqual([2048, 0.5, 20, 0, 250, 32, null]);
    // A 0,5 fps un cuadro se confirma cada 2 s: la vigencia y el retenido no bajan de 4 s.
    expect([a.vigenciaMs, a.retenidoMs]).toEqual([4000, 4000]);
    expect(a.appsExcluidas).toEqual(["1Password"]);
    expect(a.soloApp).toBeNull();
    expect(normalizarCapturaPropia({ pantalla: 2.5 }).pantalla).toBeNull();
    expect(normalizarCapturaPropia("roto")).toEqual(normalizarCapturaPropia(null));
  });

  it("pasan al lado nativo con sus nombres y se guardan SOLO en esta neurona", () => {
    const a = guardarCapturaPropia({ pantalla: 3, soloApp: "Notas", appsExcluidas: ["KeePassXC"] });
    expect(leerCapturaPropia()).toEqual(a);
    expect(JSON.parse(localStorage.getItem(CLAVE_CAPTURA_PROPIA)!)).toEqual(a);
    expect(opcionesNativasCaptura(a)).toEqual({
      lado: 1280,
      fps: 4,
      calidad: 70,
      umbral_cambio: 1.5,
      latido_ms: 2000,
      anillo: 8,
      pantalla: 3,
      vigencia_ms: 3000,
      retenido_ms: 2000,
      apps_excluidas: ["KeePassXC"],
      solo_app: "Notas",
    });
    // La pantalla y las apps excluidas son del aparato: nunca viajan con la cuenta.
    expect(SYNCED_KEYS as readonly string[]).not.toContain(CLAVE_CAPTURA_PROPIA);
    expect(NEVER_SYNCED_KEYS as readonly string[]).toContain(CLAVE_CAPTURA_PROPIA);
    localStorage.setItem(CLAVE_CAPTURA_PROPIA, "{roto");
    expect(leerCapturaPropia()).toEqual(normalizarCapturaPropia(null));
  });
});

// ── Arranque ──────────────────────────────────────────────────────────────────

describe("CapturaPropia · arranque", () => {
  it("sin invocador (fuera de la app) dice sin-soporte y no hay cuadro", async () => {
    const c = new CapturaPropia({ invocar: null });
    expect(await c.iniciar()).toEqual({ ok: false, motivo: "sin-soporte" });
    expect(await c.observar()).toBeNull();
    expect(c.vigente(1).ok).toBe(false);
  });

  it("con la puerta propia apagada no arranca (la puerta solo la enciende la persona en esta neurona)", async () => {
    const n = new NativoFalso();
    n.puerta = false;
    const c = new CapturaPropia({ invocar: n.invocar });
    expect(await c.iniciar()).toEqual({ ok: false, motivo: "puerta_apagada" });
    expect(c.estado.activa).toBe(false);
  });

  it("manda sus opciones y, si la pantalla guardada ya no existe, mira la principal y lo dice", async () => {
    const n = new NativoFalso();
    const c = new CapturaPropia({ invocar: n.invocar, ajustes: { pantalla: 99, soloApp: "Notas" } });
    const r = await c.iniciar();
    expect(r.ok).toBe(true);
    expect(c.pantallaCambiada).toBe(true);
    const inicios = n.llamadas.filter(([cmd]) => cmd === COMANDO_CAPTURA_INICIAR).map(([, a]) => (a?.opciones as Record<string, unknown>).pantalla);
    expect(inicios).toEqual([99, null]);
    expect((n.llamadas[0][1]?.opciones as Record<string, unknown>).solo_app).toBe("Notas");
  });

  it("un fallo del invocador no lanza: se queda sin captura", async () => {
    const c = new CapturaPropia({ invocar: async () => { throw new Error("roto"); } });
    expect(await c.iniciar()).toEqual({ ok: false, motivo: "roto" });
    expect(await c.refrescar()).toBeNull();
    expect(c.estado.retenida).toBe(true);
  });
});

// ── Cuadros, firma y geometría ────────────────────────────────────────────────

describe("CapturaPropia · cuadros", () => {
  it("convierte el cuadro nativo en la observación del turno con su geometría", async () => {
    const n = new NativoFalso();
    const r = reloj();
    const c = new CapturaPropia({ invocar: n.invocar, reloj: r.ahora });
    await c.iniciar();
    n.meter({ id: 1, edad: 50 });
    const o = await c.observar();
    expect(o?.cuadro).toEqual({ ancho: 640, alto: 400 });
    expect(o?.pantalla).toEqual({ id: 7, x: 100, y: 0, anchoPt: 1280, altoPt: 800, escala: 2 });
    expect(o?.obs.imagen).toBe("data:image/jpeg;base64,AAAA");
    expect(o?.obs.t).toBe(950);
    expect(c.observado).toBe(1);
    expect(c.ultimo?.meta.contrasenasTapadas).toBe(true);
  });

  it("la firma no cambia con los latidos y sí con un cambio", async () => {
    const n = new NativoFalso();
    const c = new CapturaPropia({ invocar: n.invocar, reloj: reloj().ahora });
    await c.iniciar();
    n.meter({ id: 1 });
    const f1 = (await c.observar())?.obs.firma;
    n.meter({ id: 2, cambiado: false });
    const f2 = (await c.observar())?.obs.firma;
    n.meter({ id: 3, cambiado: true });
    const f3 = (await c.observar())?.obs.firma;
    expect(f1).toBe(f2);
    expect(f3).not.toBe(f2);
  });

  it("contrasenasTapadas solo es verdad con un true literal del sistema; si no, se dice", async () => {
    const n = new NativoFalso();
    const c = new CapturaPropia({ invocar: n.invocar, reloj: reloj().ahora });
    await c.iniciar();
    n.meter({ id: 1, contrasenas: "true" });
    await c.refrescar();
    expect(c.ultimo?.meta.contrasenasTapadas).toBe(false);
    n.meter({ id: 2, contrasenas: false });
    await c.refrescar();
    expect(c.ultimo?.meta.contrasenasTapadas).toBe(false);
  });

  it("FF1221NR · sin contraseñas tapadas el turno lo avisa; con una contraseña con el foco no va la imagen", async () => {
    const n = new NativoFalso();
    const c = new CapturaPropia({ invocar: n.invocar, reloj: reloj().ahora });
    await c.iniciar();
    // Tapadas: ni aviso ni nada que quitar.
    n.meter({ id: 1 });
    const o1 = await c.observar();
    expect(o1?.obs.imagen).toBe("data:image/jpeg;base64,AAAA");
    expect(o1?.obs.texto ?? "").not.toMatch(/contraseña/);
    // Sin tapar y sin contraseña con el foco: va la imagen, con aviso.
    n.meter({ id: 2, contrasenas: false, foco: false });
    const o2 = await c.observar();
    expect(o2?.obs.imagen).toBe("data:image/jpeg;base64,AAAA");
    expect(o2?.obs.texto).toMatch(/no se pudieron tapar los campos de contraseña/);
    // Sin tapar y una contraseña con el foco: sin imagen.
    n.meter({ id: 3, contrasenas: false, foco: true });
    const o3 = await c.observar();
    expect(o3?.obs.imagen ?? null).toBeNull();
    expect(o3?.obs.texto).toMatch(/no se manda la imagen/);
    expect(c.ultimo?.meta.focoContrasena).toBe(true);
    // Tapadas y con el foco en la contraseña: va (está tapada).
    n.meter({ id: 4, foco: true });
    expect((await c.observar())?.obs.imagen).toBe("data:image/jpeg;base64,AAAA");
  });

  it("en negro por privacidad, el turno lo dice", async () => {
    const n = new NativoFalso();
    const c = new CapturaPropia({ invocar: n.invocar, reloj: reloj().ahora });
    await c.iniciar();
    n.meter({ id: 1, privacidad: "negro", motivoNegro: "app_no_visible" });
    expect((await c.observar())?.obs.texto).toMatch(/negro por privacidad \(app_no_visible\)/);
  });

  it("espera el primer cuadro recién arrancada, como mucho el tiempo de retenido", async () => {
    const n = new NativoFalso();
    const r = reloj();
    const dormir = vi.fn(async (ms: number) => {
      r.t += ms;
      if (r.t >= 1300) n.meter({ id: 1 });
    });
    const c = new CapturaPropia({ invocar: n.invocar, reloj: r.ahora, dormir });
    await c.iniciar();
    expect((await c.observar())?.obs.firma).toBe("propia:1");
    expect(dormir).toHaveBeenCalledTimes(3);
    // Si no llega ninguno, se rinde (no espera para siempre).
    const n2 = new NativoFalso();
    const r2 = reloj();
    const c2 = new CapturaPropia({ invocar: n2.invocar, reloj: r2.ahora, dormir: async (ms) => void (r2.t += ms) });
    await c2.iniciar();
    expect(await c2.observar()).toBeNull();
  });

  it("al apagarse la puerta, no queda ninguna imagen en memoria", async () => {
    const n = new NativoFalso();
    const c = new CapturaPropia({ invocar: n.invocar, reloj: reloj().ahora });
    await c.iniciar();
    n.meter({ id: 1 });
    await c.refrescar();
    expect(c.ultimo).not.toBeNull();
    n.puerta = false;
    expect(await c.refrescar()).toBeNull();
    expect(c.ultimo).toBeNull();
    expect(c.estado).toMatchObject({ activa: false, motivo: "puerta_apagada" });
  });
});

// ── Vigencia (FF-CAP-22..23) ──────────────────────────────────────────────────

describe("CapturaPropia · cuadros obsoletos y retenidos", () => {
  async function preparada() {
    const n = new NativoFalso();
    const r = reloj();
    const c = new CapturaPropia({ invocar: n.invocar, reloj: r.ahora });
    await c.iniciar();
    n.meter({ id: 1 });
    await c.refrescar();
    return { n, r, c };
  }

  it("vale mientras la pantalla se sigue viendo igual", async () => {
    const { n, r, c } = await preparada();
    expect(c.vigente(1)).toEqual({ ok: true });
    r.t += 1500;
    n.cuadros[0].edad = 100; // el nativo lo acaba de confirmar
    await c.refrescar();
    // 3,4 s después de capturarlo (más que la vigencia), pero confirmado hace 2 s.
    r.t += 1900;
    expect(c.vigente(1)).toEqual({ ok: true });
  });

  it("caduca si no se confirma, y no se puede sin respuesta reciente", async () => {
    const { r, c } = await preparada();
    r.t += 2500;
    expect(c.vigente(1)).toMatchObject({ ok: false, codigo: "frames_held" });
  });

  it("se niega si es viejo aunque la captura conteste", async () => {
    const { n, r, c } = await preparada();
    r.t += 5000;
    n.cuadros[0].edad = 4000;
    await c.refrescar();
    expect(c.vigente(1)).toMatchObject({ ok: false, codigo: "frame_stale" });
  });

  it("se niega si la pantalla cambió después o si hubo cuadros que no vimos", async () => {
    const { n, c } = await preparada();
    n.meter({ id: 2, cambiado: false });
    await c.refrescar();
    expect(c.vigente(1)).toEqual({ ok: true });
    n.meter({ id: 3, cambiado: true });
    await c.refrescar();
    expect(c.vigente(1)).toMatchObject({ ok: false, codigo: "stale_target" });
    expect(c.vigente(3)).toEqual({ ok: true });
    // Un hueco (5 tras 3) puede esconder un cambio.
    n.meter({ id: 4, cambiado: false });
    n.meter({ id: 5, cambiado: false });
    await c.refrescar();
    expect(c.vigente(3)).toMatchObject({ ok: false, codigo: "stale_target" });
  });

  it("se niega si salió del anillo, si no hay cuadros o si están retenidos o perdidos", async () => {
    const { n, c } = await preparada();
    expect(c.vigente(99)).toMatchObject({ ok: false, codigo: "frame_not_in_ring" });
    expect(c.vigente(null)).toMatchObject({ ok: false, codigo: "frame_not_in_ring" });
    for (let id = 2; id <= 10; id++) n.meter({ id, cambiado: false });
    await c.refrescar();
    expect(c.vigente(1)).toMatchObject({ ok: false, codigo: "frame_not_in_ring" });
    n.retenida = true;
    await c.refrescar();
    expect(c.vigente(10)).toMatchObject({ ok: false, codigo: "frames_held" });
    n.retenida = false;
    n.perdida = "captura: fallo";
    await c.refrescar();
    expect(c.vigente(10)).toMatchObject({ ok: false, codigo: "frames_held" });
    expect(c.estado.perdida).toBe("captura: fallo");
    const vacia = new CapturaPropia({ invocar: new NativoFalso().invocar, reloj: reloj().ahora });
    await vacia.iniciar();
    await vacia.refrescar();
    expect(vacia.vigente(1)).toMatchObject({ ok: false, codigo: "no_frames" });
  });
});

// ── Guardia del ejecutor ──────────────────────────────────────────────────────

describe("guardiaEjecutor", () => {
  const accion = (linea: string): AccionControl => ({ tipo: "click", objetivo: linea, orden: parsearLinea(linea) as AccionControl["orden"] }) as AccionControl;

  it("no deja salir nada con los cuadros retenidos y deja pasar las líneas sin entrada", async () => {
    const n = new NativoFalso();
    const c = new CapturaPropia({ invocar: n.invocar, reloj: reloj().ahora });
    await c.iniciar();
    n.meter({ id: 1 });
    await c.observar();
    n.retenida = true;
    const base = vi.fn<EjecutorFn>(async () => ({ ok: true }));
    const g = guardiaEjecutor(base, c);
    expect(await g(accion("click 10 20"))).toMatchObject({ ok: false, codigo: "frames_held" });
    expect(base).not.toHaveBeenCalled();
    expect((await g(accion('say "hola"'))).ok).toBe(true);
  });

  it("un cambio ajeno antes de actuar se rechaza; tras una acción propia, el cambio es nuestro", async () => {
    const n = new NativoFalso();
    const c = new CapturaPropia({ invocar: n.invocar, reloj: reloj().ahora });
    await c.iniciar();
    n.meter({ id: 1 });
    await c.observar();
    const base = vi.fn<EjecutorFn>(async () => {
      n.meter({ id: n.cuadros[n.cuadros.length - 1].id + 1, cambiado: true }); // el clic cambia la pantalla
      return { ok: true };
    });
    const g = guardiaEjecutor(base, c);
    expect((await g(accion("click 10 20"))).ok).toBe(true);
    expect((await g(accion('type "hola"'))).ok).toBe(true);
    // Turno nuevo: alguien (la persona, una app) cambia la pantalla antes de la primera orden.
    await c.observar();
    n.meter({ id: 99, cambiado: true });
    expect(await g(accion("click 1 1"))).toMatchObject({ ok: false, codigo: "stale_target" });
  });
});

// ── La sesión de la neurona propia ────────────────────────────────────────────

describe("crearControlDirecto · neurona propia con captura", () => {
  const decisor: DecisorFn = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 });
  const compuerta: CompuertaFn = async (_a, ctx) => ({ ejecutar: true, modo: ctx.modo, requiereConfirmacion: false, veredicto: "permitir" });

  it("arranca la captura, mapea el clic del cuadro a la pantalla del sistema y para al acabar", async () => {
    const n = new NativoFalso();
    n.meter({ id: 1 });
    // El nativo arranca con un cuadro ya listo (el doble lo conserva al iniciar).
    const iniciar = n.invocar;
    n.invocar = async (cmd, args) => {
      const r = await iniciar(cmd, args);
      if (cmd === COMANDO_CAPTURA_INICIAR && !n.cuadros.length) n.meter({ id: 1 });
      return r;
    };
    const llamadas: LlamadaEntradaPropia[] = [];
    const captura = new CapturaPropia({ invocar: n.invocar });
    const control = crearControlDirecto({
      destino: "neurona-propia",
      modo: "conducir",
      planificador: crearPlanificadorFalso([["click 10 20"], ["done"]]),
      decisor,
      compuerta,
      capturaPropia: captura,
      verificarHecho: false,
      puertos: { nativo: { puertaPropia: () => true, invocar: async (l) => (llamadas.push(l), { ok: true }) } },
      bloqueos: crearRegistroBloqueos(),
    });
    expect(control.captura).toBe(captura);
    const r = await control.ejecutar("x");
    expect(r.final, JSON.stringify([r.mensaje, r.codigo, r.plan])).toBe("done");
    expect(llamadas).toHaveLength(1);
    const sobre = llamadas[0].args.sobre;
    expect(sobre.pantalla).toBe(7);
    // Cuadro 640×400 de una pantalla de 1280×800 puntos en x=100: (10,20) → (121, 41).
    const mover = sobre.eventos.find((e) => e.tipo === "mouse_move" || e.tipo === "mouse_down");
    expect([mover?.x, mover?.y]).toEqual([121, 41]);
    expect(control.ejecutor.contexto.cuadro).toEqual({ ancho: 640, alto: 400 });
    // Fuera de una tarea, esta neurona no se mira.
    expect(n.llamadas.map(([cmd]) => cmd)).toContain(COMANDO_CAPTURA_PARAR);
    expect(captura.estado.activa).toBe(false);
  });

  it("con la puerta apagada no hay cuadro y el clic no sale", async () => {
    const n = new NativoFalso();
    n.puerta = false;
    const nativo = vi.fn(async () => ({ ok: true }));
    const control = crearControlDirecto({
      destino: "neurona-propia",
      modo: "conducir",
      planificador: crearPlanificadorFalso([["click 10 20"], ["done"]]),
      decisor,
      compuerta,
      capturaPropia: new CapturaPropia({ invocar: n.invocar }),
      verificarHecho: false,
      puertos: { nativo: { puertaPropia: () => true, invocar: nativo } },
      bloqueos: crearRegistroBloqueos(),
    });
    await control.ejecutar("x");
    expect(nativo).not.toHaveBeenCalled();
  });

  // FF1221NI · La neurona propia observa el cuadro de la captura Y la tabla nativa `#N`, en el mismo cuadro.
  const TABLA_NATIVA = {
    tabla: "w3",
    app: "notepad.exe",
    recortada: false,
    filas: [{ n: 1, rol: "AXButton", nombre: "Aceptar", x: 420, y: 50, w: 80, h: 20, habilitado: true, capa: "dialog", seguro: false }],
  };

  function controlConTabla(privacidad?: string) {
    const n = new NativoFalso();
    const base = n.invocar;
    const tablas: string[] = [];
    const invocar: InvocarFn = async (cmd, args) => {
      if (cmd === "control_tabla_elementos_propia") {
        tablas.push(cmd);
        return { ok: true, tabla: TABLA_NATIVA };
      }
      if (cmd === "control_puerta_propia_estado") return { concedida: true, parada: false, motor: "windows-sendinput", soporte: true, vigia: true };
      const r = await base(cmd, args);
      if (cmd === COMANDO_CAPTURA_INICIAR && !n.cuadros.length) n.meter({ id: 1, ...(privacidad ? { privacidad } : {}) });
      return r;
    };
    n.invocar = invocar;
    const planificador = crearPlanificadorFalso([["done"]]);
    const control = crearControlDirecto({
      destino: "neurona-propia",
      modo: "conducir",
      planificador,
      decisor,
      compuerta,
      capturaPropia: new CapturaPropia({ invocar }),
      invocarNativo: invocar as never,
      verificarHecho: false,
      bloqueos: crearRegistroBloqueos(),
    });
    return { control, planificador, tablas };
  }

  it("FF1221NI: el turno lleva el cuadro de la captura y la tabla nativa pasada a ESE cuadro", async () => {
    const { control, planificador, tablas } = controlConTabla();
    const r = await control.ejecutar("x");
    expect(r.final, JSON.stringify([r.mensaje, r.codigo])).toBe("done");
    expect(tablas.length).toBeGreaterThan(0);
    const entrada = planificador.llamadas[0];
    expect(entrada.imagen).toMatch(/^data:image\/jpeg;base64,/);
    // Pantalla de 1280×800 puntos en x=100 vista en un cuadro de 640×400: (420,50,80,20) → (160,25,40,10), centro @180,30.
    expect(entrada.contexto).toContain('#1 button "Aceptar" (in open dialog) @180,30');
  });

  it("FF1221NI: con la captura recortada por privacidad (solo una app, excluidas o en negro) no se lee la tabla nativa", async () => {
    for (const privacidad of ["solo_app", "excluidas", "negro"]) {
      const { control, planificador, tablas } = controlConTabla(privacidad);
      await control.ejecutar("x");
      expect(tablas, privacidad).toHaveLength(0);
      expect(planificador.llamadas[0].contexto, privacidad).not.toContain("Aceptar");
    }
  });

  it("`capturaPropia: false` la apaga y un `observar` propio manda", () => {
    const c1 = crearControlDirecto({ destino: "neurona-propia", capturaPropia: false, decisor, compuerta, planificador: crearPlanificadorFalso([["done"]]) });
    expect(c1.captura).toBeNull();
    const c2 = crearControlDirecto({ destino: "neurona-propia", observar: () => null, capturaPropia: new CapturaPropia({ invocar: null }), decisor, compuerta, planificador: crearPlanificadorFalso([["done"]]) });
    expect(c2.captura).toBeNull();
    // Dentro del OS no hay captura propia.
    expect(crearControlDirecto({ decisor, compuerta, planificador: crearPlanificadorFalso([["done"]]) }).captura).toBeNull();
  });
});
