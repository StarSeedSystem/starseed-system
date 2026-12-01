/**
 * (MAN1130P) Tests para mensajes de actualización en español llano.
 * Contrato: architecture/centro-versiones-1105.md §9.
 */
import { describe, expect, it } from "vitest";
import {
  mensajeDeError,
  mensajeFaltaPlataforma,
  mensajePublicacionParcial,
  notaVersionPrueba,
  formatearErrorActualizacion,
  describirError,
  type MensajeActualizacion,
} from "../mensaje-actualizacion";

describe("mensajeDeError: traduce errores técnicos a español llano", () => {
  it("caso real del 30-11: falta plataforma en latest-prueba.json (Mac)", () => {
    const crudo = 'None of the fallback platforms ["darwin-aarch64-app", "darwin-aarch64"] were found in the response platforms object';
    const versionInstalada = "0.5.1-prueba.22";

    const msg = mensajeDeError(crudo, versionInstalada);

    expect(msg.tipo).toBe("ámbar");
    expect(msg.texto).toBe(
      "Esta versión todavía no tiene archivo para tu sistema; sigues en la 0.5.1-prueba.22, que funciona. Se volverá a mirar sola."
    );
    expect(msg.detalleTecnico).toBe(crudo);
    expect(msg.reintentable).toBe(true);
  });

  it("error de red: mensaje llano y reintentable", () => {
    const crudo = "TypeError: Failed to fetch";
    const versionInstalada = "0.5.0";

    const msg = mensajeDeError(crudo, versionInstalada);

    expect(msg.tipo).toBe("rojo");
    expect(msg.texto).toBe("Sin conexión: lo intentaré cuando vuelva la red.");
    expect(msg.reintentable).toBe(true);
  });

  it("error 504 de GitHub: mensaje con código y reintentable", () => {
    const crudo = "HTTP status server error (504 Gateway Timeout)";
    const versionInstalada = "0.5.1-prueba.23";

    const msg = mensajeDeError(crudo, versionInstalada);

    expect(msg.tipo).toBe("rojo");
    expect(msg.texto).toContain("GitHub no respondió");
    expect(msg.texto).toContain("(504)");
    expect(msg.texto).toContain("Reintenta");
    expect(msg.reintentable).toBe(true);
  });

  it("error de firma: mensaje claro y reintentable", () => {
    const crudo = "The signature could not be verified";
    const versionInstalada = "0.5.1";

    const msg = mensajeDeError(crudo, versionInstalada);

    expect(msg.tipo).toBe("rojo");
    expect(msg.texto).toContain("firma");
    expect(msg.texto).toContain("no es válida");
    expect(msg.reintentable).toBe(true);
  });

  it("error 404: versión no existe para este sistema", () => {
    const crudo = "HTTP 404 Not Found";
    const versionInstalada = "0.5.1-prueba.24";

    const msg = mensajeDeError(crudo, versionInstalada);

    expect(msg.tipo).toBe("rojo");
    expect(msg.texto).toContain("aún no está publicada");
    expect(msg.reintentable).toBe(true);
  });

  it("sin error (null/undefined): mensaje vacío, no reintentable", () => {
    const msg = mensajeDeError(null, "0.5.0");

    expect(msg.texto).toBe("");
    expect(msg.detalleTecnico).toBeNull();
    expect(msg.reintentable).toBe(false);
  });

  it("error genérico desconocido: incluye el texto original truncado", () => {
    const crudo = "Error raro inesperado con muchos caracteres ".repeat(10);
    const versionInstalada = "0.5.0";

    const msg = mensajeDeError(crudo, versionInstalada);

    expect(msg.tipo).toBe("rojo");
    expect(msg.texto).toContain("No se pudo comprobar actualizaciones");
    // detalleTecnico es el texto crudo truncado a 300 chars
    expect(msg.detalleTecnico).toContain("Error raro inesperado");
    expect(msg.detalleTecnico!.length).toBeLessThanOrEqual(300);
  });
});

describe("mensajeFaltaPlataforma: caso específico sin-plataforma", () => {
  it("devuelve mensaje llano con versión instalada y sin detalle técnico", () => {
    const msg = mensajeFaltaPlataforma("0.5.1-prueba.22");

    expect(msg.tipo).toBe("ámbar");
    expect(msg.texto).toBe(
      "Esta versión todavía no tiene archivo para tu sistema; sigues en la 0.5.1-prueba.22, que funciona. Se volverá a mirar sola."
    );
    expect(msg.detalleTecnico).toBeNull();
    expect(msg.reintentable).toBe(true);
  });

  it("permite añadir detalle técnico opcional", () => {
    const detalle = "platforms object missing darwin-aarch64";
    const msg = mensajeFaltaPlataforma("0.5.1-prueba.23", detalle);

    expect(msg.detalleTecnico).toBe(detalle);
  });
});

describe("mensajePublicacionParcial: para el estado del director", () => {
  it("lista las plataformas que faltan y dice que se reintentará", () => {
    const msg = mensajePublicacionParcial("0.5.1-prueba.23", ["macOS"]);

    expect(msg).toContain("0.5.1-prueba.23");
    expect(msg).toContain("A MEDIAS");
    expect(msg).toContain("macOS");
    expect(msg).toContain("GitHub no asignó máquina");
    expect(msg).toContain("reintentará la pierna faltante una vez");
  });

  it("maneja múltiples plataformas faltantes", () => {
    const msg = mensajePublicacionParcial("0.5.1-prueba.24", ["macOS", "Linux"]);

    expect(msg).toContain("macOS, Linux");
  });
});

describe("notaVersionPrueba: versión basada en última publicada + 1", () => {
  it("con última publicada: usa su número + 1", () => {
    const nota = notaVersionPrueba("0.5.0", "0.5.1-prueba.22", 100);

    expect(nota).toContain("0.5.1-prueba.23");
    expect(nota).toContain("basada en la última publicada (0.5.1-prueba.22) + 1");
  });

  it("sin última publicada: usa número de ejecución de GitHub", () => {
    const nota = notaVersionPrueba("0.5.0", null, 100);

    expect(nota).toContain("0.5.1-prueba.100");
    expect(nota).toContain("no hay última publicada");
    expect(nota).toContain("n.º de ejecución de GitHub (100)");
  });
});

describe("compatibilidad: re-exporta formatearErrorActualizacion y describirError", () => {
  it("formatearErrorActualizacion sigue funcionando igual", () => {
    const result = formatearErrorActualizacion(
      'None of the fallback platforms ["darwin-aarch64"] were found in the response platforms object',
      "0.5.1-prueba.22"
    );

    expect(result).not.toBeNull();
    expect(result!.tipo).toBe("ámbar");
    expect(result!.texto).toContain("sigues en la 0.5.1-prueba.22");
  });

  it("describirError sigue clasificando errores", () => {
    expect(describirError("HTTP 504").codigo).toBe("github");
    expect(describirError("Failed to fetch").codigo).toBe("sin-conexion");
    expect(describirError("were found in the response platforms object").codigo).toBe("sin-plataforma");
  });
});

describe("MensajeActualizacion: tipo correcto para cada caso", () => {
  it("sin-plataforma → ámbar", () => {
    const crudo = 'None of the fallback platforms ["darwin-aarch64"] were found in the response platforms object';
    const msg = mensajeDeError(crudo, "0.5.1-prueba.1");
    expect(msg.tipo).toBe("ámbar");
  });

  it("github/tiempo/firma/sin-conexion → rojo", () => {
    expect(mensajeDeError("HTTP 504", "0.5.0").tipo).toBe("rojo");
    expect(mensajeDeError("timed out", "0.5.0").tipo).toBe("rojo");
    expect(mensajeDeError("signature invalid", "0.5.0").tipo).toBe("rojo");
    expect(mensajeDeError("Failed to fetch", "0.5.0").tipo).toBe("rojo");
  });
});