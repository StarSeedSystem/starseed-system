import { describe, it, expect, vi } from "vitest";
import { crearTransporteEnj, conectarSesion, viasDeEnlaces, type PuertoMalla } from "../transporte-malla";
import { escribirMensajeEnj, leerMensajeEnj, type MensajeEnj } from "../protocolo";
import type { SesionEnjambre } from "../enjambre";

function crearPuertoFalso(): PuertoMalla & {
  enviarTexto: ReturnType<typeof vi.fn>;
  alTexto: ReturnType<typeof vi.fn>;
  _callbacks: Array<(par: string, via: string | null, texto: string) => void>;
  simularEntrega: (par: string, via: string | null, texto: string) => void;
} {
  const callbacks: Array<(par: string, via: string | null, texto: string) => void> = [];
  return {
    _callbacks: callbacks,
    enviarTexto: vi.fn((_par: string, _via: string | null, _texto: string) => true),
    alTexto: vi.fn((cb: (par: string, via: string | null, texto: string) => void) => {
      callbacks.push(cb);
      return () => {
        const idx = callbacks.indexOf(cb);
        if (idx >= 0) callbacks.splice(idx, 1);
      };
    }),
    simularEntrega: (par: string, via: string | null, texto: string) => {
      for (const cb of callbacks) {
        cb(par, via, texto);
      }
    },
  };
}

function crearSesionFalsa(): Pick<SesionEnjambre, "alMensaje"> {
  return {
    alMensaje: vi.fn<(par: string, via: string | null, msg: MensajeEnj) => Promise<void>>(),
  };
}

describe("transporte-malla", () => {
  describe("crearTransporteEnj", () => {
    it("serializa el mensaje con escribirMensajeEnj y llama a puerto.enviarTexto", () => {
      const puerto = crearPuertoFalso();
      const transporte = crearTransporteEnj(puerto);

      const msg: MensajeEnj = {
        t: "enj.anuncio",
        id: "a".repeat(64),
        rol: "sembradora",
        completo: true,
        capa: true,
      };

      transporte.enviar("par1", "via1", msg as unknown as Record<string, unknown>);

      expect(puerto.enviarTexto).toHaveBeenCalledTimes(1);
      const [par, via, texto] = puerto.enviarTexto.mock.calls[0];
      expect(par).toBe("par1");
      expect(via).toBe("via1");

      const parseado = JSON.parse(texto);
      expect(parseado.t).toBe("enj.anuncio");
      expect(parseado.id).toBe(msg.id);
      expect(parseado.rol).toBe("sembradora");
    });

    it("no envía si puerto.enviarTexto devuelve false", () => {
      const puerto = crearPuertoFalso();
      puerto.enviarTexto.mockReturnValue(false);
      const transporte = crearTransporteEnj(puerto);

      const msg: MensajeEnj = { t: "enj.anuncio", id: "a".repeat(64), rol: "sembradora", completo: false, capa: false };
      transporte.enviar("par1", null, msg as unknown as Record<string, unknown>);

      expect(puerto.enviarTexto).toHaveBeenCalledTimes(1);
    });

    it("no propaga la excepción si puerto.enviarTexto lanza", () => {
      const puerto = crearPuertoFalso();
      puerto.enviarTexto.mockImplementation(() => { throw new Error("fallo red"); });
      const transporte = crearTransporteEnj(puerto);

      const msg: MensajeEnj = { t: "enj.anuncio", id: "a".repeat(64), rol: "sembradora", completo: false, capa: false };

      expect(() => transporte.enviar("par1", "via1", msg as unknown as Record<string, unknown>)).not.toThrow();
      expect(puerto.enviarTexto).toHaveBeenCalledTimes(1);
    });

    it("descarta mensajes mayores a 256 KiB sin enviar", () => {
      const puerto = crearPuertoFalso();
      const transporte = crearTransporteEnj(puerto);

      const msgGrande: MensajeEnj = {
        t: "enj.trozo",
        id: "a".repeat(64),
        rq: 1,
        i: 0,
        d: new Uint8Array(300 * 1024), // 300 KiB > 256 KiB
      };

      transporte.enviar("par1", "via1", msgGrande as unknown as Record<string, unknown>);

      expect(puerto.enviarTexto).not.toHaveBeenCalled();
    });

    it("envía mensajes cuyo JSON serializado cabe en 256 KiB", () => {
      const puerto = crearPuertoFalso();
      const transporte = crearTransporteEnj(puerto);

      // Un mensaje pequeño que seguro cabe
      const msgPequeno: MensajeEnj = {
        t: "enj.anuncio",
        id: "a".repeat(64),
        rol: "sembradora",
        completo: true,
        capa: true,
      };

      transporte.enviar("par1", "via1", msgPequeno as unknown as Record<string, unknown>);

      expect(puerto.enviarTexto).toHaveBeenCalledTimes(1);
    });

    it("descarta mensajes cuyo JSON serializado supera 256 KiB", () => {
      const puerto = crearPuertoFalso();
      const transporte = crearTransporteEnj(puerto);

      // Un trozo grande que al serializarse (base64) supera 256 KiB
      const msgGrande: MensajeEnj = {
        t: "enj.trozo",
        id: "a".repeat(64),
        rq: 1,
        i: 0,
        d: new Uint8Array(200 * 1024), // ~200 KiB -> base64 ~267 KiB > 256 KiB
      };

      transporte.enviar("par1", "via1", msgGrande as unknown as Record<string, unknown>);

      expect(puerto.enviarTexto).not.toHaveBeenCalled();
    });
  });

  describe("conectarSesion", () => {
    it("se suscribe al puerto y llama a sesion.alMensaje con el objeto parseado", () => {
      const puerto = crearPuertoFalso();
      const sesion = crearSesionFalsa();

      const desuscribir = conectarSesion(sesion, puerto);

      expect(puerto.alTexto).toHaveBeenCalledTimes(1);

      const msg: MensajeEnj = { t: "enj.anuncio", id: "a".repeat(64), rol: "sembradora", completo: true, capa: true };
      const texto = JSON.stringify(escribirMensajeEnj(msg));

      puerto.simularEntrega("par1", "via1", texto);

      expect(sesion.alMensaje).toHaveBeenCalledTimes(1);
      expect(sesion.alMensaje).toHaveBeenCalledWith("par1", "via1", expect.objectContaining({ t: "enj.anuncio", id: msg.id }));

      desuscribir();
    });

    it("descarta textos que no empiezan por {", () => {
      const puerto = crearPuertoFalso();
      const sesion = crearSesionFalsa();

      conectarSesion(sesion, puerto);

      puerto.simularEntrega("par1", "via1", "no es json");
      puerto.simularEntrega("par1", "via1", "");
      puerto.simularEntrega("par1", "via1", "  {");

      expect(sesion.alMensaje).not.toHaveBeenCalled();
    });

    it("descarta textos mayores a 300 KiB", () => {
      const puerto = crearPuertoFalso();
      const sesion = crearSesionFalsa();

      conectarSesion(sesion, puerto);

      const textoGrande = "{" + "x".repeat(301 * 1024) + "}";
      puerto.simularEntrega("par1", "via1", textoGrande);

      expect(sesion.alMensaje).not.toHaveBeenCalled();
    });

    it("acepta textos JSON válidos de hasta 300 KiB", () => {
      const puerto = crearPuertoFalso();
      const sesion = crearSesionFalsa();

      conectarSesion(sesion, puerto);

      // JSON válido que cabe en 300 KiB
      const msg: MensajeEnj = { t: "enj.anuncio", id: "a".repeat(64), rol: "sembradora", completo: true, capa: true };
      const texto = JSON.stringify(escribirMensajeEnj(msg));
      // Verificar que el texto cabe
      expect(texto.length).toBeLessThan(300 * 1024);
      puerto.simularEntrega("par1", "via1", texto);

      expect(sesion.alMensaje).toHaveBeenCalledTimes(1);
    });

    it("descarta textos mayores a 300 KiB aunque sean JSON válido", () => {
      const puerto = crearPuertoFalso();
      const sesion = crearSesionFalsa();

      conectarSesion(sesion, puerto);

      // Crear un JSON válido pero muy grande
      const grande = { t: "enj.anuncio", id: "a".repeat(64), rol: "sembradora", completo: true, capa: true, extra: "x".repeat(301 * 1024) };
      const textoGrande = JSON.stringify(grande);
      expect(textoGrande.length).toBeGreaterThan(300 * 1024);
      puerto.simularEntrega("par1", "via1", textoGrande);

      expect(sesion.alMensaje).not.toHaveBeenCalled();
    });

    it("no propaga errores de JSON.parse", () => {
      const puerto = crearPuertoFalso();
      const sesion = crearSesionFalsa();

      conectarSesion(sesion, puerto);

      puerto.simularEntrega("par1", "via1", "{ json invalido: }");
      puerto.simularEntrega("par1", "via1", "{ \"t\": \"enj.anuncio\" }"); // válido pero incompleto, leerMensajeEnj devolverá null

      expect(sesion.alMensaje).not.toHaveBeenCalled();
    });

    it("no propaga errores de sesion.alMensaje", () => {
      const puerto = crearPuertoFalso();
      const sesion = crearSesionFalsa();
      vi.mocked(sesion.alMensaje).mockImplementation(() => { throw new Error("error motor"); });

      conectarSesion(sesion, puerto);

      const msg: MensajeEnj = { t: "enj.anuncio", id: "a".repeat(64), rol: "sembradora", completo: true, capa: true };
      const texto = JSON.stringify(escribirMensajeEnj(msg));

      expect(() => puerto.simularEntrega("par1", "via1", texto)).not.toThrow();
      expect(sesion.alMensaje).toHaveBeenCalledTimes(1);
    });

    it("la función devuelta desuscribe y detiene la entrega", () => {
      const puerto = crearPuertoFalso();
      const sesion = crearSesionFalsa();

      const desuscribir = conectarSesion(sesion, puerto);

      const msg: MensajeEnj = { t: "enj.anuncio", id: "a".repeat(64), rol: "sembradora", completo: true, capa: true };
      const texto = JSON.stringify(escribirMensajeEnj(msg));

      // Simular entrega a través del puerto
      puerto.simularEntrega("par1", "via1", texto);
      expect(sesion.alMensaje).toHaveBeenCalledTimes(1);

      desuscribir();

      // Simular otra entrega a través del puerto (no debería llegar a la sesión)
      puerto.simularEntrega("par1", "via1", texto);
      expect(sesion.alMensaje).toHaveBeenCalledTimes(1); // no incrementa
    });
  });

  describe("viasDeEnlaces", () => {
    it("adapta enlaces a ViaInfo con capacidad en Kbps y costo numérico", () => {
      const enlaces = [
        { id: "ble-1", tipo: "ble-gatt", mbps: 1, costo: true },
        { id: "wifi-1", tipo: "lan-tcp", mbps: 100, costo: false },
        { id: "sim-1", tipo: "simulador" }, // sin mbps ni costo
      ];

      const vias = viasDeEnlaces(enlaces);

      expect(vias).toHaveLength(3);
      expect(vias[0]).toEqual({
        id: "ble-1",
        lana: "ble-gatt",
        capacidadKbps: 1000, // 1 Mbps = 1000 Kbps
        latenciaMs: null,
        costo: 1,
        fiabilidad: undefined,
      });
      expect(vias[1]).toEqual({
        id: "wifi-1",
        lana: "lan-tcp",
        capacidadKbps: 100000, // 100 Mbps = 100000 Kbps
        latenciaMs: null,
        costo: 0,
        fiabilidad: undefined,
      });
      expect(vias[2]).toEqual({
        id: "sim-1",
        lana: "simulador",
        capacidadKbps: null,
        latenciaMs: null,
        costo: undefined,
        fiabilidad: undefined,
      });
    });

    it("devuelve array vacío si no hay enlaces", () => {
      expect(viasDeEnlaces([])).toEqual([]);
    });
  });

  describe("integración: mensaje enviado por transporte llega al otro lado", () => {
    it("un mensaje enviado por el transporte llega como el mismo objeto al otro lado de un puerto falso emparejado", () => {
      const puertoA = crearPuertoFalso();
      const puertoB = crearPuertoFalso();

      const sesionA = crearSesionFalsa();
      const sesionB = crearSesionFalsa();

      const transporteA = crearTransporteEnj(puertoA);
      const transporteB = crearTransporteEnj(puertoB);

      conectarSesion(sesionA, puertoA);
      conectarSesion(sesionB, puertoB);

      // Simular que lo que envía A llega a B y viceversa
      puertoA.enviarTexto.mockImplementation((par, via, texto) => {
        // Entregar a B
        puertoB.simularEntrega(par, via, texto);
        return true;
      });

      puertoB.enviarTexto.mockImplementation((par, via, texto) => {
        // Entregar a A
        puertoA.simularEntrega(par, via, texto);
        return true;
      });

      const msg: MensajeEnj = {
        t: "enj.anuncio",
        id: "b".repeat(64),
        rol: "recolectora",
        completo: false,
        capa: false,
        kbps: 5000,
      };

      transporteA.enviar("parB", "via1", msg as unknown as Record<string, unknown>);

      expect(sesionB.alMensaje).toHaveBeenCalledTimes(1);
      const [recibidoPar, recibidoVia, recibidoMsg] = vi.mocked(sesionB.alMensaje).mock.calls[0];
      expect(recibidoPar).toBe("parB");
      expect(recibidoVia).toBe("via1");
      expect(recibidoMsg).toEqual(msg);
    });
  });

  describe("texto basura no llega al motor", () => {
    it("varios tipos de basura son descartados silenciosamente", () => {
      const puerto = crearPuertoFalso();
      const sesion = crearSesionFalsa();

      conectarSesion(sesion, puerto);

      const basuras = [
        "hola mundo",
        "",
        "   ",
        "{",
        "[1,2,3]",
        "null",
        "true",
        "123",
        "{ \"t\": \"enj.anuncio\" }", // válido JSON pero leerMensajeEnj lo rechaza (falta id, v, etc.)
        "{ \"v\": 1, \"t\": \"enj.anuncio\", \"id\": \"x\" }", // id inválido (no 64 hex)
      ];

      for (const basura of basuras) {
        puerto.simularEntrega("par1", "via1", basura);
      }

      expect(sesion.alMensaje).not.toHaveBeenCalled();
    });
  });
});