import { describe, expect, it } from "vitest";
import { esPublicable, motivoNoPublicable, type ContenidoPublicable } from "../publico-permitido";

const RAIZ_VALIDA = "ab".repeat(32);
const FIRMA_VALIDA: ContenidoPublicable["firma"] = {
  fp: "id:" + "a".repeat(32),
  sig: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  pub: { crv: "P-256", kty: "EC", x: "x".repeat(43), y: "y".repeat(43) },
};

function baseValido(): ContenidoPublicable {
  return {
    ambito: "publico",
    raiz: RAIZ_VALIDA,
    tamano: 1024,
    nombre: "archivo.txt",
    mime: "text/plain",
    consentimientoPublico: true,
    firma: FIRMA_VALIDA,
  };
}

describe("esPublicable", () => {
  it("devuelve true para contenido válido con todos los requisitos", () => {
    expect(esPublicable(baseValido())).toBe(true);
  });

  it("devuelve false si el ámbito no es público", () => {
    expect(esPublicable({ ...baseValido(), ambito: "privado" })).toBe(false);
    expect(esPublicable({ ...baseValido(), ambito: "grupo" })).toBe(false);
    expect(esPublicable({ ...baseValido(), ambito: "comunidad" })).toBe(false);
  });

  it("devuelve false si falta consentimiento público", () => {
    expect(esPublicable({ ...baseValido(), consentimientoPublico: false })).toBe(false);
  });

  it("devuelve false si la raíz es inválida", () => {
    expect(esPublicable({ ...baseValido(), raiz: "zz".repeat(32) })).toBe(false);
    expect(esPublicable({ ...baseValido(), raiz: "corto" })).toBe(false);
    expect(esPublicable({ ...baseValido(), raiz: "" })).toBe(false);
  });

  it("devuelve false si falta la firma", () => {
    expect(esPublicable({ ...baseValido(), firma: undefined })).toBe(false);
  });

  it("devuelve false si la firma es inválida (huella malformada)", () => {
    expect(esPublicable({ ...baseValido(), firma: { ...FIRMA_VALIDA, fp: "mal" } })).toBe(false);
  });

  it("devuelve false si la firma es inválida (firma base64 malformada)", () => {
    expect(esPublicable({ ...baseValido(), firma: { ...FIRMA_VALIDA, sig: "!!!!" } })).toBe(false);
  });

  it("devuelve false si el nombre contiene caracteres de control", () => {
    expect(esPublicable({ ...baseValido(), nombre: "archivo\u0000.txt" })).toBe(false);
  });

  it("devuelve false si el MIME es inválido", () => {
    expect(esPublicable({ ...baseValido(), mime: "invalido" })).toBe(false);
    expect(esPublicable({ ...baseValido(), mime: "text/" })).toBe(false);
  });

  it("devuelve false si el tamaño es negativo o desmesurado", () => {
    expect(esPublicable({ ...baseValido(), tamano: -1 })).toBe(false);
    expect(esPublicable({ ...baseValido(), tamano: 2 ** 40 + 1 })).toBe(false);
  });
});

describe("motivoNoPublicable", () => {
  it("devuelve null para contenido válido", () => {
    expect(motivoNoPublicable(baseValido())).toBeNull();
  });

  it("devuelve el motivo cuando el ámbito no es público", () => {
    expect(motivoNoPublicable({ ...baseValido(), ambito: "privado" })).toBe("ámbito no público");
  });

  it("devuelve el motivo cuando falta consentimiento público", () => {
    expect(motivoNoPublicable({ ...baseValido(), consentimientoPublico: false })).toBe("sin consentimiento público");
  });

  it("devuelve el motivo cuando la raíz es inválida", () => {
    expect(motivoNoPublicable({ ...baseValido(), raiz: "zz".repeat(32) })).toBe("raíz inválida");
  });

  it("devuelve el motivo cuando falta la firma", () => {
    expect(motivoNoPublicable({ ...baseValido(), firma: undefined })).toBe("sin firma verificada");
  });

  it("devuelve el motivo cuando la firma es inválida", () => {
    expect(motivoNoPublicable({ ...baseValido(), firma: { ...FIRMA_VALIDA, fp: "mal" } })).toBe("firma inválida");
  });

  it("devuelve el motivo cuando el nombre tiene caracteres prohibidos", () => {
    expect(motivoNoPublicable({ ...baseValido(), nombre: "archivo\u0000.txt" })).toBe("nombre con caracteres prohibidos");
  });

  it("devuelve el motivo cuando el MIME es inválido", () => {
    expect(motivoNoPublicable({ ...baseValido(), mime: "invalido" })).toBe("MIME inválido");
  });

  it("devuelve el motivo cuando el tamaño es inválido", () => {
    expect(motivoNoPublicable({ ...baseValido(), tamano: -1 })).toBe("tamaño inválido");
  });

  it("devuelve el motivo para contenido con secretos detectados", () => {
    const conSecreto = { ...baseValido(), nombre: "clave_secreta_API_KEY.txt" };
    expect(motivoNoPublicable(conSecreto)).toBe("contiene secretos o claves");
  });

  it("devuelve el motivo para rutas de sistema", () => {
    const conRuta = { ...baseValido(), nombre: "/etc/passwd" };
    expect(motivoNoPublicable(conRuta)).toBe("contiene rutas de sistema");
  });

  it("devuelve el motivo para ejecutables sin firma", () => {
    const exe = { ...baseValido(), mime: "application/x-executable", firma: undefined };
    expect(motivoNoPublicable(exe)).toBe("ejecutable sin firma");
  });

  it("devuelve el motivo para índices o listados", () => {
    const indice = { ...baseValido(), mime: "application/vnd.starseed.indice+json" };
    expect(motivoNoPublicable(indice)).toBe("índice o listado no permitido");
  });
});