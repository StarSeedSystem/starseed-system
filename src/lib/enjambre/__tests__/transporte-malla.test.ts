import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { crearTransporteEnj, conectarSesion } from "../transporte-malla";
import type { SesionEnjambre } from "../enjambre";

type PuertoFalso = {
  enviarTexto: (par: string, via: string | null, texto: string) => boolean;
  alTexto: (cb: (par: string, via: string | null, texto: string) => void) => () => void;
};

const crearPuertoFalso = (): PuertoFalso => {
  let cb: ((par: string, via: string | null, texto: string) => void) | undefined;

  const alTexto = (callback: (par: string, via: string | null, texto: string) => void) => {
    cb = callback;
    return () => {
      cb = undefined;
    };
  };

  const enviarTexto = (par: string, via: string | null, texto: string): boolean => {
    cb?.(par, via, texto);
    return true;
  };

  return { alTexto, enviarTexto };
};

describe("transporte-malla", () => {
  let sesion1: Pick<SesionEnjambre, "alMensaje">;
  let puertoFalso: PuertoFalso;
  let desuscribir: () => void;

  beforeEach(() => {
    sesion1 = { alMensaje: vi.fn() };
    puertoFalso = crearPuertoFalso();
    desuscribir = conectarSesion(sesion1, puertoFalso);
  });

  afterEach(() => {
    desuscribir();
  });

  it("un mensaje enviado por el transporte llega como el mismo objeto al otro lado de un puerto falso emparejado", () => {
    const transporte = crearTransporteEnj(puertoFalso);

    const msg: any = { t: "enj.anuncio", id: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", rol: "sembradora", completo: true };
    transporte.enviar("parA", null, msg);

    expect((sesion1.alMensaje as vi.Mock).mock.calls.length).toBe(1);
    expect((sesion1.alMensaje as vi.Mock).mock.calls[0][2]).toEqual({ ...msg, v: 1 });
  });

  it("texto basura que no empiece por { no llega al motor", () => {
    puertoFalso.enviarTexto("parA", null, "texto sin llaves");

    expect((sesion1.alMensaje as vi.Mock).mock.calls.length).toBe(0);
  });

  it("JSON.parse error no escapa el motor", () => {
    puertoFalso.enviarTexto("parA", null, "{ esto no es json valido }");

    expect((sesion1.alMensaje as vi.Mock).mock.calls.length).toBe(0);
  });

  it("mensajes > 256 KiB no se envían cuando el puerto devuelve false", () => {
    let recibido = false;
    const puertoRechazado: PuertoFalso = {
      enviarTexto: (par: string, via: string | null, texto: string): boolean => {
        if (texto.length > 256 * 1024) return false;
        recibido = true;
        return true;
      },
      alTexto: (cb: (par: string, via: string | null, texto: string) => void) => {
        const cancelar = puertoFalso.alTexto(cb);
        return () => cancelar();
      }
    };
    const transporte = crearTransporteEnj(puertoRechazado);

    const dados = new Uint8Array(300 * 1024);
    const msg: any = { t: "enj.trozo", id: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", rq: 1, i: 0, d: dados };
    transporte.enviar("parA", null, msg);

    expect(recibido).toBe(false);
  });

  it("desuscribir detiene la entrega", () => {
    const transporte = crearTransporteEnj(puertoFalso);
    const msg: any = { t: "enj.anuncio", id: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", rol: "sembradora", completo: true };

    desuscribir();
    transporte.enviar("parA", null, msg);
    expect((sesion1.alMensaje as vi.Mock).mock.calls.length).toBe(0);
  });

  it("mensaje con objeto válido llega correctamente", () => {
    const transporte = crearTransporteEnj(puertoFalso);

    const msg: any = { t: "enj.pide", id: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", rq: 1, i: 0, prueba: false };
    transporte.enviar("parA", null, msg);

    expect((sesion1.alMensaje as vi.Mock).mock.calls.length).toBe(1);
    expect((sesion1.alMensaje as vi.Mock).mock.calls[0][2]).toEqual({ ...msg, v: 1 });
  });
});