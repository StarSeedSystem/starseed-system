import { describe, expect, it } from "vitest";
import { estadoEnVivo, reflejoMicrofono } from "@/lib/onboarding/reflejo-microfono";

const base = { activado: false, intentado: false, visor: "" };

describe("reflejoMicrofono", () => {
  it("marca activo solo si se activó y el micrófono sigue concedido", () => {
    const r = reflejoMicrofono({ ...base, estado: "granted", activado: true, intentado: true });
    expect(r.activo).toBe(true);
    expect(r.boton).toBe("Sentidos de Aurora activos");
    expect(r.tono).toBe("ok");
  });

  it("no dice «activos» si el permiso se denegó", () => {
    const r = reflejoMicrofono({ ...base, estado: "denied", intentado: true });
    expect(r.activo).toBe(false);
    expect(r.boton).toBe("Reintentar los sentidos de Aurora");
    expect(r.aviso).toContain("Micrófono denegado");
    expect(r.tono).toBe("error");
  });

  it("deja de estar activo si el permiso se pierde después", () => {
    const r = reflejoMicrofono({ ...base, estado: "denied", activado: true, intentado: true });
    expect(r.activo).toBe(false);
  });

  it("explica el bloqueo del visor embebido", () => {
    const r = reflejoMicrofono({ ...base, estado: "denied", intentado: true, visor: "esta app" });
    expect(r.aviso).toContain("Esta app bloquea el micrófono");
    expect(r.tono).toBe("aviso");
  });

  it("empieza la frase del visor con mayúscula", () => {
    const r = reflejoMicrofono({ ...base, estado: "denied", visor: "el visor integrado de Claude" });
    expect(r.aviso.startsWith("El visor integrado de Claude")).toBe(true);
  });

  it("avisa si se cerró el diálogo sin conceder", () => {
    const r = reflejoMicrofono({ ...base, estado: "prompt", intentado: true });
    expect(r.aviso).toContain("No concediste el micrófono");
    expect(r.tono).toBe("aviso");
  });

  it("antes de pulsar, reconoce un permiso ya concedido", () => {
    const r = reflejoMicrofono({ ...base, estado: "granted" });
    expect(r.activo).toBe(false);
    expect(r.boton).toBe("Empezar con los sentidos de Aurora");
    expect(r.aviso).toContain("ya está concedido");
  });

  it("antes de pulsar, no afirma nada si el navegador no deja consultar", () => {
    for (const estado of [undefined, "prompt", "unsupported"] as const) {
      const r = reflejoMicrofono({ ...base, estado });
      expect(r.tono).toBe("neutro");
      expect(r.aviso).toContain("Activa el micrófono");
    }
  });

  it("tras intentarlo, distingue «no disponible» y «error»", () => {
    const sin = reflejoMicrofono({ ...base, estado: "unsupported", intentado: true });
    const mal = reflejoMicrofono({ ...base, estado: "error", intentado: true });
    expect(sin.aviso).toContain("no permite usar el micrófono");
    expect(mal.aviso).toContain("No se pudo comprobar");
  });
});

describe("estadoEnVivo", () => {
  it("aplica una revocación hecha con la ventana abierta", () => {
    expect(estadoEnVivo("granted", "denied")).toBe("denied");
    expect(estadoEnVivo("granted", "prompt")).toBe("prompt");
  });

  it("no pisa un dato bueno si el navegador no deja consultar", () => {
    expect(estadoEnVivo("granted", "unsupported")).toBe("granted");
    expect(estadoEnVivo(undefined, "unsupported")).toBe("unsupported");
  });
});
