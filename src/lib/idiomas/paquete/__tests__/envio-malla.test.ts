import { describe, it, expect } from "vitest";
import {
  leerMensajeIdioma,
  ofertaDe,
  trozosParaEnviar,
  Receptor,
  textoConfirmar,
  type MensajeIdioma,
  type PaqueteIdioma,
} from "../envio-malla";

describe("leerMensajeIdioma", () => {
  it("debe devolver null para mensaje malformado", () => {
    expect(leerMensajeIdioma(null)).toBeNull();
    expect(leerMensajeIdioma(undefined)).toBeNull();
    expect(leerMensajeIdioma("hola")).toBeNull();
  });

  it("debe aceptar mensaje de tipo idioma-oferta", () => {
    const msg: MensajeIdioma = {
      k: "idioma-oferta",
      v: 1,
      codigo: "es-ES",
      nombre: "Español",
      trozos: 10,
      digest: "abc123",
      bytes: 1024,
    };
    expect(leerMensajeIdioma(msg)).not.toBeNull();
  });

  it("debe rechentar oferta con más de 4096 trozos", () => {
    const msg: MensajeIdioma = {
      k: "idioma-oferta",
      v: 1,
      codigo: "es-ES",
      nombre: "Español",
      trozos: 5000,
      digest: "abc123",
      bytes: 1024,
    };
    expect(leerMensajeIdioma(msg)).toBeNull();
  });

  it("debe aceptar mensaje de tipo idioma-pedir", () => {
    const msg: MensajeIdioma = {
      k: "idioma-pedir",
      v: 1,
      digest: "abc123",
      desde: 0,
    };
    expect(leerMensajeIdioma(msg)).not.toBeNull();
  });

  it("debe aceptar mensaje de tipo idioma-trozo", () => {
    const msg: MensajeIdioma = {
      k: "idioma-trozo",
      v: 1,
      digest: "abc123",
      n: 0,
      datos: "SGVsbG8=",
    };
    expect(leerMensajeIdioma(msg)).not.toBeNull();
  });

  it("debe rechazar trozo con datos inválidos base64", () => {
    const msg: MensajeIdioma = {
      k: "idioma-trozo",
      v: 1,
      digest: "abc123",
      n: 0,
      datos: "!!!invalid!!!",
    };
    expect(leerMensajeIdioma(msg)).toBeNull();
  });

  it("debe rechazar trozo con datos > 32 KiB", () => {
    const datosLargos = "A".repeat(32 * 1024 + 1);
    const msg: MensajeIdioma = {
      k: "idioma-trozo",
      v: 1,
      digest: "abc123",
      n: 0,
      datos: datosLargos,
    };
    expect(leerMensajeIdioma(msg)).toBeNull();
  });
});

describe("ofertaDe", () => {
  it("debe crear un mensaje de oferta a partir de un paquete", () => {
    const paquete: PaqueteIdioma = {
      codigo: "en-US",
      nombre: "English",
      trozos: 20,
      digest: "def456",
      bytes: 5000,
    };
    const msg = ofertaDe(paquete) as Extract<MensajeIdioma, { k: "idioma-oferta" }>;
    expect(msg.k).toBe("idioma-oferta");
    expect(msg.codigo).toBe("en-US");
    expect(msg.nombre).toBe("English");
    expect(msg.trozos).toBe(20);
    expect(msg.digest).toBe("def456");
    expect(msg.bytes).toBe(5000);
  });
});

describe("trozosParaEnviar", () => {
  it("debe generar trozos desde la posición indicada", () => {
    const paquete: PaqueteIdioma = {
      codigo: "fr-FR",
      nombre: "Francés",
      trozos: 10,
      digest: "abc123",
      bytes: 1000,
    };
    const trozos = trozosParaEnviar(paquete, 0, 3) as Extract<MensajeIdioma, { k: "idioma-trozo" }>[];
    expect(trozos.length).toBe(3);
    expect(trozos[0].n).toBe(0);
    expect(trozos[1].n).toBe(1);
    expect(trozos[2].n).toBe(2);
  });

  it("debe no generar trozos si desde >= trozos totales", () => {
    const paquete: PaqueteIdioma = {
      codigo: "de-DE",
      nombre: "Alemán",
      trozos: 5,
      digest: "abc123",
      bytes: 500,
    };
    const trozos = trozosParaEnviar(paquete, 10);
    expect(trozos).toEqual([]);
  });

  it("debe limitar el número máximo de trozos", () => {
    const paquete: PaqueteIdioma = {
      codigo: "it-IT",
      nombre: "Italiano",
      trozos: 100,
      digest: "abc123",
      bytes: 5000,
    };
    const trozos = trozosParaEnviar(paquete, 0, 50);
    expect(trozos.length).toBe(50);
  });
});

describe("Receptor", () => {
  const validar = (p: unknown) => {
    return (
      typeof p === "object" &&
      p !== null &&
      (p as any).k === "idioma-oferta" &&
      typeof (p as any).codigo === "string" &&
      (p as any).codigo.length > 0 &&
      typeof (p as any).nombre === "string" &&
      (p as any).nombre.length > 0 &&
      typeof (p as any).trozos === "number" &&
      (p as any).trozos <= 4096
    );
  };

  it("debe aceptar una oferta válida", () => {
    const receptor = new Receptor(validar);
    const m: MensajeIdioma = {
      k: "idioma-oferta",
      v: 1,
      codigo: "es-ES",
      nombre: "Español",
      trozos: 10,
      digest: "abc123",
      bytes: 1024,
    };
    const resultado = receptor.alMensaje(m);
    expect(resultado.estado).toBe("recibiendo");
    expect(resultado.paquete).toBeDefined();
  });

  it("debe rechazar oferta con más de 4096 trozos", () => {
    const receptor = new Receptor(validar);
    const m: MensajeIdioma = {
      k: "idioma-oferta",
      v: 1,
      codigo: "es-ES",
      nombre: "Español",
      trozos: 5000,
      digest: "abc123",
      bytes: 1024,
    };
    const resultado = receptor.alMensaje(m);
    expect(resultado.estado).toBe("error");
    expect(resultado.error).toContain("4096");
  });

  it("debe rechazar oferta inválida", () => {
    const receptor = new Receptor(validar);
    const m: MensajeIdioma = {
      k: "idioma-oferta",
      v: 1,
      codigo: "",
      nombre: "",
      trozos: 1,
      digest: "",
      bytes: 0,
    };
    const resultado = receptor.alMensaje(m);
    expect(resultado.estado).toBe("error");
  });

  it("debe manejar trozo y guardar por n", () => {
    const receptor = new Receptor(validar);
    const m: MensajeIdioma = {
      k: "idioma-trozo",
      v: 1,
      digest: "abc123",
      n: 0,
      datos: "SGVsbG8=",
    };
    const resultado = receptor.alMensaje(m);
    expect(resultado.estado).toBe("recibiendo");
  });
});

describe("textoConfirmar", () => {
  it("debe generar texto de confirmación", () => {
    const m: Extract<MensajeIdioma, { k: "idioma-oferta" }> = {
      k: "idioma-oferta",
      v: 1,
      codigo: "es-ES",
      nombre: "Español",
      trozos: 10,
      digest: "abc123",
      bytes: 1048576,
    };
    const resultado = textoConfirmar(m, "Juan");
    expect(resultado).toContain("Juan");
    expect(resultado).toContain("Español");
    expect(resultado).toContain("1 MB");
  });

  it("debe mostrar MB correctos para bytes grandes", () => {
    const m: Extract<MensajeIdioma, { k: "idioma-oferta" }> = {
      k: "idioma-oferta",
      v: 1,
      codigo: "fr-FR",
      nombre: "Francés",
      trozos: 50,
      digest: "abc123",
      bytes: 5_242_880,
    };
    const resultado = textoConfirmar(m, "María");
    expect(resultado).toContain("5 MB");
  });
});