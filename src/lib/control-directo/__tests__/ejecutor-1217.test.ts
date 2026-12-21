// @vitest-environment jsdom
/**
 * Pruebas del ejecutor de 1217, migradas en FFS1221-06 a la orden tipada de la gramática (`Orden`).
 * La API vieja (`OrdenGramatica`, `ordenAMausbot`, `ordenANativo`, `ordenACanalRemoto`) fingía ejecutar y
 * desapareció; cada intención de las pruebas viejas sigue aquí contra el ejecutor real.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  ejecutarOrden,
  __setPuertosMock,
  __resetPuertos,
  esReversible,
  nivelPermite,
  ordenesRemotas,
  llamadaEntradaPropia,
  type ContextoEjecucion,
  type PuertoMausbot,
  type PuertoCanalRemoto,
} from "../ejecutor";
import { parsearLinea, type Orden } from "../gramatica";
import { EstadoSostenido, Mapeo } from "../mapeo";
import type { RespuestaOrden } from "@/lib/control-remoto/orden";

function o(linea: string): Orden {
  const p = parsearLinea(linea, { ancho: 1024, alto: 768 });
  if (!p || p.tipo !== "orden") throw new Error(`no es una orden: ${linea}`);
  return p;
}

const rectOriginal = HTMLElement.prototype.getBoundingClientRect;
const elementoEn = () => document.getElementById("btn");

beforeEach(() => {
  document.body.innerHTML = `<button id="btn">Guardar</button>`;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, toJSON: () => ({}) }) as DOMRect;
});
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = rectOriginal;
  __resetPuertos();
  vi.clearAllMocks();
});

describe("ejecutor · utilidades puras", () => {
  // En 1221 la reversibilidad sale de la gramática (MUTANTES de sesion.ts): lo que cambia el estado
  // (click, type, press, drag, open) no se da por reversible; el resto sí.
  describe("esReversible", () => {
    for (const l of ["scroll 1 1 0 10", "move 1 1", "point 1 1", "inspect 0 0 10 10", "circle 5 5 3", "wait 10", 'say "hola"', 'done "ok"']) {
      it(`marca «${l}» como reversible`, () => expect(esReversible(o(l))).toBe(true));
    }
    for (const l of ["click 1 1", 'type "x"', "press return", "drag 1 1 5 5", 'open "/memorias"']) {
      it(`marca «${l}» como NO reversible`, () => expect(esReversible(o(l))).toBe(false));
    }
  });

  describe("nivelPermite", () => {
    it("respeta jerarquía ver < controlar < modificar < administrar", () => {
      expect(nivelPermite("ver", "ver")).toBe(true);
      expect(nivelPermite("ver", "controlar")).toBe(false);
      expect(nivelPermite("controlar", "controlar")).toBe(true);
      expect(nivelPermite("modificar", "controlar")).toBe(true);
      expect(nivelPermite("administrar", "modificar")).toBe(true);
      expect(nivelPermite("controlar", "administrar")).toBe(false);
    });
  });

  describe("órdenes remotas (antes ordenACanalRemoto)", () => {
    const cuadro = { ancho: 1000, alto: 500 };
    it("click es un gesto en el punto real", () => {
      const r = ordenesRemotas(o("click 500 250"), cuadro);
      if ("codigo" in r) throw new Error(r.motivo);
      expect(r.ordenes[0].nombre).toBe("gesto");
      expect((r.ordenes[0].args.dedos as { puntos: number[][] }[])[0].puntos[0].slice(0, 2)).toEqual([0.5005, 0.501]);
    });
    it("type es texto", () => {
      const r = ordenesRemotas(o('type "hola"'), cuadro);
      if ("codigo" in r) throw new Error(r.motivo);
      expect(r.ordenes).toEqual([{ nombre: "texto", args: { texto: "hola" } }]);
    });
    it("lo que el vocabulario remoto no tiene se dice", () => {
      expect(ordenesRemotas(o("move 1 1"), cuadro)).toMatchObject({ codigo: "no_remote_mapping" });
      expect(ordenesRemotas(o("press cmd+c"), cuadro)).toMatchObject({ codigo: "no_remote_mapping" });
    });
  });

  describe("llamada nativa (antes ordenANativo)", () => {
    const m = new Mapeo(100, 100, { id: 1, x: 0, y: 0, anchoPt: 100, altoPt: 100, escala: 1 });
    it("click, type, press, drag y scroll se planean como eventos del sistema", () => {
      const tipos = (l: string) => {
        const r = llamadaEntradaPropia(o(l), m, new EstadoSostenido(), "conducir", null);
        if (!("comando" in r)) throw new Error(r.motivo);
        return r.args.sobre.eventos.map((e) => e.tipo);
      };
      expect(tipos("click 10 10")).toEqual(["mouse_move", "mouse_down", "mouse_up"]);
      expect(tipos('type "hola"')).toEqual(["unicode"]);
      expect(tipos("press return")).toEqual(["key_down", "key_up"]);
      expect(tipos("drag 1 1 50 50")[0]).toBe("mouse_move");
      expect(tipos("scroll 5 5 0 40")).toEqual(["mouse_move", "scroll"]);
    });
    it("open va aparte como destino a abrir", () => {
      const r = llamadaEntradaPropia(o('open "Notas"'), m, new EstadoSostenido(), "conducir", null);
      if (!("comando" in r)) throw new Error(r.motivo);
      expect(r.args.sobre.abrir).toBe("Notas");
      expect(r.args.sobre.eventos).toEqual([]);
    });
  });
});

describe("ejecutor · destino OS (Mausbot)", () => {
  let mausbotMock: PuertoMausbot;
  let ctxBase: ContextoEjecucion;

  beforeEach(() => {
    mausbotMock = { puedeActuar: vi.fn().mockResolvedValue({ ok: true, requiereConfirmacion: false }), anunciarAccion: vi.fn() };
    __setPuertosMock({ mausbot: mausbotMock, dom: { elementoEn } });
    ctxBase = { destino: "os", dispositivoId: "device-test", modo: "conducir", nivelDestino: "controlar" };
  });

  it("ejecuta click en modo conducir con nivel controlar", async () => {
    let clics = 0;
    document.getElementById("btn")!.addEventListener("click", () => (clics += 1));
    const res = await ejecutarOrden(o("click 10 10"), ctxBase);
    expect(res).toMatchObject({ ok: true, ejecutado: true, destino: "os", via: "dom-events" });
    expect(clics).toBe(1);
    expect(mausbotMock.puedeActuar).toHaveBeenCalledWith({ deviceId: "device-test", nivel: "aplicar", reversible: false });
    expect(mausbotMock.anunciarAccion).toHaveBeenCalled();
  });

  it("modo ensayo no ejecuta (dry-run)", async () => {
    const res = await ejecutarOrden(o("click 10 10"), { ...ctxBase, modo: "ensayo" });
    expect(res).toMatchObject({ ejecutado: false, via: "dry-run" });
  });

  it("usa nivel 'aplicar-bajo' en modo fondo", async () => {
    const res = await ejecutarOrden(o("click 10 10"), { ...ctxBase, modo: "fondo" });
    expect(res.ok).toBe(true);
    expect(mausbotMock.puedeActuar).toHaveBeenCalledWith(expect.objectContaining({ nivel: "aplicar-bajo" }));
  });

  it("bloquea si Mausbot no puede actuar (permiso denegado)", async () => {
    vi.mocked(mausbotMock.puedeActuar).mockResolvedValueOnce({ ok: false, motivo: "Permiso agent desactivado" });
    const res = await ejecutarOrden(o("click 10 10"), ctxBase);
    expect(res).toMatchObject({ ok: false, ejecutado: false, codigo: "level_denied", motivo: "Permiso agent desactivado" });
  });

  it("pide confirmación si Mausbot lo requiere", async () => {
    vi.mocked(mausbotMock.puedeActuar).mockResolvedValueOnce({ ok: true, requiereConfirmacion: true, motivo: "Acción no reversible" });
    document.body.innerHTML = `<input id="btn">`;
    (document.getElementById("btn") as HTMLInputElement).focus();
    const res = await ejecutarOrden(o('type "hola"'), { ...ctxBase, modo: "fondo" });
    expect(res).toMatchObject({ ok: true, ejecutado: false, requiereConfirmacion: true, codigo: "needs_confirmation" });
    expect((document.getElementById("btn") as HTMLInputElement).value).toBe("");
  });

  it("fallo si puerto Mausbot no está disponible", async () => {
    const res = await ejecutarOrden(o("click 10 10"), ctxBase, {});
    expect(res).toMatchObject({ ok: false, codigo: "no_port" });
    expect(res.motivo).toMatch(/Puerto Mausbot no disponible/);
  });

  it("press ya no es «no soportada»: llega como teclas reales al elemento con foco", async () => {
    const teclas: string[] = [];
    document.addEventListener("keydown", (e) => teclas.push(e.key));
    const res = await ejecutarOrden(o("press escape"), ctxBase);
    expect(res).toMatchObject({ ok: true, via: "dom-keys" });
    expect(teclas).toEqual(["Escape"]);
  });
});

describe("ejecutor · destino neurona propia (nativo)", () => {
  const ctx: ContextoEjecucion = {
    destino: "neurona-propia",
    modo: "conducir",
    nivelDestino: "controlar",
    cuadro: { ancho: 100, alto: 100 },
    pantalla: { id: 1, x: 0, y: 0, anchoPt: 100, altoPt: 100, escala: 1 },
  };

  it("sin puerta nativa: no disponible, con motivo honesto", async () => {
    const res = await ejecutarOrden(o("click 10 10"), ctx, {});
    expect(res).toMatchObject({ ok: false, ejecutado: false, codigo: "native_gate_missing" });
  });

  it("con puerta: invoca el comando tipado con los eventos de type y press", async () => {
    const invocar = vi.fn(async () => ({ ok: true }));
    const puertos = { nativo: { puertaPropia: () => true, invocar } };
    // Sin el foco observado, escribir pregunta antes (FRV1221A · ALTA-5); aceptado, llega al comando nativo.
    expect(await ejecutarOrden(o('type "hola"'), ctx, puertos)).toMatchObject({ codigo: "needs_confirmation", ejecutado: false });
    expect((await ejecutarOrden(o('type "hola"'), ctx, puertos, { confirmado: true })).via).toBe("nativo-propio");
    // Return con el foco desconocido pregunta antes (compuerta de Freefall); aceptado, llega al comando nativo.
    expect(await ejecutarOrden(o("press return"), ctx, puertos)).toMatchObject({ codigo: "needs_confirmation", ejecutado: false });
    expect((await ejecutarOrden(o("press return"), ctx, puertos, { confirmado: true })).via).toBe("nativo-propio");
    expect(invocar).toHaveBeenCalledTimes(2);
  });

  it("say no toca la pantalla en ningún destino", async () => {
    const res = await ejecutarOrden(o('say "hola"'), ctx, {});
    expect(res).toMatchObject({ ok: true, ejecutado: false, via: "noop" });
  });
});

describe("ejecutor · destino otra neurona (canal remoto)", () => {
  let canalMock: PuertoCanalRemoto;
  let ctxBase: ContextoEjecucion;
  const ok: RespuestaOrden = { tipo: "respuesta", nonce: "abc", ok: true, motivo: "" };

  beforeEach(() => {
    canalMock = { mandarOrden: vi.fn().mockResolvedValue(ok) };
    __setPuertosMock({ canalRemoto: canalMock });
    ctxBase = { destino: "otra-neurona", neuronaDestino: "neurona-remota", modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 1024, alto: 768 } };
  });

  it("envía click a otra neurona como gesto", async () => {
    const res = await ejecutarOrden(o("click 512 384"), ctxBase);
    expect(res).toMatchObject({ ok: true, ejecutado: true, via: "gesto-remoto" });
    expect(canalMock.mandarOrden).toHaveBeenCalledWith("neurona-remota", "gesto", expect.anything(), { nivel: "controlar" });
  });

  it("envía type a otra neurona como texto", async () => {
    // Sin el foco observado no se escribe en silencio (FRV1221A · ALTA-5): pregunta y nada sale.
    expect(await ejecutarOrden(o('type "hola"'), ctxBase)).toMatchObject({ codigo: "needs_confirmation", ejecutado: false });
    expect(canalMock.mandarOrden).not.toHaveBeenCalled();
    await ejecutarOrden(o('type "hola"'), ctxBase, undefined, { confirmado: true });
    expect(canalMock.mandarOrden).toHaveBeenCalledWith("neurona-remota", "texto", { texto: "hola" }, { nivel: "controlar" });
  });

  it("falla si falta neuronaDestino", async () => {
    const res = await ejecutarOrden(o("click 1 1"), { ...ctxBase, neuronaDestino: undefined });
    expect(res.ok).toBe(false);
    expect(res.codigo).toBeTruthy();
  });

  it("move existe en la gramática pero no en el vocabulario remoto", async () => {
    const res = await ejecutarOrden(o("move 1 1"), ctxBase);
    expect(res).toMatchObject({ ok: false, codigo: "no_remote_mapping" });
    expect(canalMock.mandarOrden).not.toHaveBeenCalled();
  });

  it("falla si nivel destino insuficiente para la acción", async () => {
    const res = await ejecutarOrden(o("click 1 1"), { ...ctxBase, nivelDestino: "ver" });
    expect(res).toMatchObject({ ok: false, codigo: "level_denied" });
  });

  it("propaga el motivo si el canal remoto devuelve fallo", async () => {
    vi.mocked(canalMock.mandarOrden).mockResolvedValueOnce({ tipo: "respuesta", nonce: "abc", ok: false, motivo: "sin-sesion" });
    const res = await ejecutarOrden(o("click 1 1"), ctxBase);
    expect(res).toMatchObject({ ok: false, ejecutado: false, codigo: "remote_failed" });
    expect(res.motivo).toContain("sin-sesion");
  });

  it("falla si canal remoto no está disponible", async () => {
    const res = await ejecutarOrden(o("click 1 1"), ctxBase, {});
    expect(res).toMatchObject({ ok: false, codigo: "no_port", motivo: "Canal remoto no disponible" });
  });
});

describe("ejecutor · compuerta de seguridad integrada", () => {
  let mausbotMock: PuertoMausbot;
  const ctxBase: ContextoEjecucion = { destino: "os", dispositivoId: "device-test", modo: "conducir", nivelDestino: "controlar" };

  beforeEach(() => {
    mausbotMock = { puedeActuar: vi.fn().mockResolvedValue({ ok: true, requiereConfirmacion: false }), anunciarAccion: vi.fn() };
    __setPuertosMock({ mausbot: mausbotMock, dom: { elementoEn, resaltar: () => {} } });
  });

  it("modo guía no actúa (guide_mode)", async () => {
    const res = await ejecutarOrden(o("click 10 10"), { ...ctxBase, modo: "guia" });
    expect(res).toMatchObject({ ejecutado: false, codigo: "guide_mode" });
  });

  it("modo guía permite señalar", async () => {
    const res = await ejecutarOrden(o("point 10 10"), { ...ctxBase, modo: "guia" });
    expect(res).toMatchObject({ ok: true, via: "overlay" });
  });

  it("bloquea por doble Esc", async () => {
    const res = await ejecutarOrden(o("click 10 10"), { ...ctxBase, dobleEscActivo: true });
    expect(res).toMatchObject({ ejecutado: false, codigo: "stopped" });
    expect(res.motivo).toContain("Esc");
  });

  it("bloquea por entrada de usuario activa", async () => {
    const res = await ejecutarOrden(o("click 10 10"), { ...ctxBase, entradaUsuarioActiva: true });
    expect(res).toMatchObject({ ejecutado: false, codigo: "input_nack" });
  });

  it("bloquea campos de contraseña", async () => {
    document.body.innerHTML = `<input id="btn" type="password">`;
    (document.getElementById("btn") as HTMLInputElement).focus();
    const res = await ejecutarOrden(o('type "secreto"'), ctxBase);
    expect(res).toMatchObject({ ejecutado: false, codigo: "secure_field" });
    expect((document.getElementById("btn") as HTMLInputElement).value).toBe("");
  });

  it("bloquea si nivel destino es 'ver' en modo fondo", async () => {
    const res = await ejecutarOrden(o("click 10 10"), { ...ctxBase, modo: "fondo", nivelDestino: "ver" });
    expect(res.ejecutado).toBe(false);
    expect(res.codigo).toBe("level_denied");
  });
});

describe("ejecutor · validación de entrada", () => {
  it("rechaza modo inválido", async () => {
    const ctx = { destino: "os", modo: "inventado", nivelDestino: "controlar" } as unknown as ContextoEjecucion;
    const res = await ejecutarOrden(o("click 1 1"), ctx, {});
    expect(res).toMatchObject({ ok: false, codigo: "bad_command" });
    expect(res.motivo).toContain("inválido");
  });

  it("rechaza nivel destino inválido", async () => {
    const ctx = { destino: "os", modo: "conducir", nivelDestino: "inventado" } as unknown as ContextoEjecucion;
    const res = await ejecutarOrden(o("click 1 1"), ctx, {});
    expect(res.ok).toBe(false);
    expect(res.motivo).toContain("inválido");
  });
});
