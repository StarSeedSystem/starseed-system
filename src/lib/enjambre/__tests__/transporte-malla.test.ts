import { describe, expect, it, vi } from "vitest";
import type { SesionEnjambre } from "../enjambre";
import {
  conectarSesion,
  crearTransporteEnj,
  viasDeEnlaces,
  type PuertoMalla,
} from "../transporte-malla";

type TextoMalla = (par: string, via: string | null, texto: string) => void;

interface ParMalla {
  a: PuertoMalla;
  b: PuertoMalla;
  emitir(destino: "a" | "b", par: string, via: string | null, texto: string): void;
}

function crearPuertosEmparejados(): ParMalla {
  const suscriptores = new Map<string, TextoMalla>();
  const puerto = (id: string): PuertoMalla => ({
    enviarTexto(par, via, texto) {
      const cb = suscriptores.get(par);
      if (!cb) return false;
      cb(id, via, texto);
      return true;
    },
    alTexto(cb) {
      suscriptores.set(id, cb);
      return () => suscriptores.delete(id);
    },
  });
  const a = puerto("a");
  const b = puerto("b");
  return {
    a,
    b,
    emitir(destino, par, via, texto) {
      suscriptores.get(destino)?.(par, via, texto);
    },
  };
}

const MENSAJE = {
  v: 1,
  t: "enj.anuncio",
  id: "ab".repeat(32),
  rol: "sembradora",
  completo: true,
  capa: true,
};

describe("transporte de la malla", () => {
  it("entrega el mismo mensaje entre dos sesiones emparejadas", () => {
    const puertos = crearPuertosEmparejados();
    const alMensaje = vi.fn<SesionEnjambre["alMensaje"]>(async () => {});
    conectarSesion({ alMensaje }, puertos.b);
    const transporte = crearTransporteEnj(puertos.a);

    transporte.enviar("b", "via", MENSAJE);

    expect(alMensaje).toHaveBeenCalledTimes(1);
    expect(alMensaje).toHaveBeenCalledWith("a", "via", MENSAJE);
  });

  it("descarta texto que no es un objeto JSON válido", () => {
    const puertos = crearPuertosEmparejados();
    const alMensaje = vi.fn<SesionEnjambre["alMensaje"]>(async () => {});
    conectarSesion({ alMensaje }, puertos.b);

    puertos.emitir("b", "a", null, "basura");
    puertos.emitir("b", "a", null, "{roto");
    puertos.emitir("b", "a", null, `{"x":"${"a".repeat(300 * 1024)}"}`);

    expect(alMensaje).not.toHaveBeenCalled();
  });

  it("no envía mensajes de más de 256 KiB", () => {
    const enviarTexto = vi.fn(() => true);
    const puerto: PuertoMalla = {
      enviarTexto,
      alTexto: vi.fn(() => () => {}),
    };
    const transporte = crearTransporteEnj(puerto);

    transporte.enviar("par", null, { datos: "a".repeat(256 * 1024 + 1) });

    expect(enviarTexto).not.toHaveBeenCalled();
  });
  it("no propaga fallos del puerto de salida", () => {
    const rechazo: PuertoMalla = {
      enviarTexto: vi.fn(() => false),
      alTexto: vi.fn(() => () => {}),
    };
    const error: PuertoMalla = {
      enviarTexto: vi.fn(() => {
        throw new Error("puerto caído");
      }),
      alTexto: vi.fn(() => () => {}),
    };

    expect(() => crearTransporteEnj(rechazo).enviar("par", null, MENSAJE)).not.toThrow();
    expect(() => crearTransporteEnj(error).enviar("par", null, MENSAJE)).not.toThrow();
  });

  it("no propaga fallos del motor y permite desuscribir", async () => {
    const puertos = crearPuertosEmparejados();
    const alMensaje = vi.fn<SesionEnjambre["alMensaje"]>(async () => {
      throw new Error("fallo del motor");
    });
    const baja = conectarSesion({ alMensaje }, puertos.b);

    expect(() => puertos.emitir("b", "a", "via", JSON.stringify(MENSAJE))).not.toThrow();
    expect(alMensaje).toHaveBeenCalledTimes(1);

    baja();
    puertos.emitir("b", "a", "via", JSON.stringify(MENSAJE));

    expect(alMensaje).toHaveBeenCalledTimes(1);
    await Promise.resolve();
  });

  it("adapta los enlaces a las vías del planificador", () => {
    const vias = viasDeEnlaces([
      { id: "ble", tipo: "ble-gatt", mbps: 2, costo: false },
      { id: "red", tipo: "lan-tcp", costo: true },
    ]);

    expect(vias).toEqual([
      { id: "ble", lana: "ble-gatt", capacidadKbps: 2000, latenciaMs: null, costo: 0 },
      { id: "red", lana: "lan-tcp", capacidadKbps: null, latenciaMs: null, costo: 1 },
    ]);
  });
});
