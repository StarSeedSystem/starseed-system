import { describe, expect, it } from "vitest";
import {
  destinoDeTarjeta,
  planTraspasoNFC,
  LIMITE_NFC_BYTES,
  type DestinoNFC,
  type ResultadoEnvioNFC,
  type Carga,
  type TipoTransporte,
} from "../transporte-nfc";

const tarjeta = (neuronaId: string, transportes?: { tipo: "ble" | "wifi-direct" | "lan" | "malla"; direccion: string }[]): DestinoNFC => {
  return {
    neuronaId,
    transportes: transportes ?? [
      { tipo: "ble", direccion: "ble://" + neuronaId },
      { tipo: "wifi-direct", direccion: "wifi-direct://" + neuronaId },
      { tipo: "lan", direccion: "lan://" + neuronaId },
      { tipo: "malla", direccion: "malla://" + neuronaId },
    ],
  };
};

describe("NFC1126E · destino de tarjeta", () => {
  it("extrae neuronaId y transportes de la tarjeta", () => {
    const t = tarjeta("neurona-test", [
      { tipo: "ble", direccion: "ble://neurona-test" },
      { tipo: "lan", direccion: "lan://neurona-test" },
    ]);
    const d = destinoDeTarjeta(t as any, "neurona-test");
    expect(d.neuronaId).toBe("neurona-test");
    expect(d.transportes).toEqual(["ble", "lan"]);
  });

  it("usa transportes por defecto si no se dan", () => {
    const t = tarjeta("neurona-defecto");
    const d = destinoDeTarjeta(t as any);
    expect(d.transportes).toContain("ble");
    expect(d.transportes).toContain("wifi-direct");
    expect(d.transportes).toContain("lan");
    expect(d.transportes).toContain("malla");
  });
});

describe("NFC1126E · límites de NFC", () => {
  it("el límite de NFC es 32 KB", () => {
    expect(LIMITE_NFC_BYTES).toBe(32 * 1024);
  });

  it("los textos menores a 32 KB pueden viajar por NFC", () => {
    const texto = "a".repeat(LIMITE_NFC_BYTES - 1);
    expect(texto.length).toBeLessThan(LIMITE_NFC_BYTES);
  });
});

describe("ResultadoEnvioNFC", () => {
  it("contiene los campos esenciales", () => {
    const r: ResultadoEnvioNFC = {
      ok: true,
      transportesUsados: ["ble"],
      confirmado: true,
      enlace: { id: "ble:123", tipo: "ble" },
    };
    expect(r.ok).toBe(true);
    expect(r.confirmado).toBe(true);
    expect(r.enlace?.tipo).toBe("ble");
  });
});

describe("NFC1126E · planTraspasoNFC", () => {
  const textoPequeno: Carga = { tipo: "texto", bytes: 100 };
  const archivoGrande: Carga = { tipo: "archivo", bytes: 5_000_000 };
  const cerebro: Carga = { tipo: "cerebro", bytes: 100 };
  const permiso: Carga = { tipo: "permiso", bytes: 10, permiso: "senales" as const };

  const TODOS: TipoTransporte[] = ["ble", "wifi-direct", "lan", "malla"];

  it("lo pequeño (< 32 KB) y con toque viaja por NFC", () => {
    const p = planTraspasoNFC(textoPequeno, TODOS, true, "cuenta_nueva");
    expect(p).toEqual({ ok: true, via: "nfc", transportes: [], cifrada: true });
  });

  it("carga grande viaja por sesión cifrada", () => {
    const p = planTraspasoNFC(archivoGrande, TODOS, true, "misma_cuenta");
    expect(p).toEqual({ ok: true, via: "sesion", transportes: TODOS, cifrada: true });
  });

  it("cerebros van por sesión", () => {
    const p = planTraspasoNFC(cerebro, TODOS, true, "misma_cuenta");
    expect(p).toEqual({ ok: true, via: "sesion", transportes: TODOS, cifrada: true });
  });

  it("permisos van por sesión", () => {
    const p = planTraspasoNFC(permiso, TODOS, true, "misma_cuenta");
    expect(p).toEqual({ ok: true, via: "sesion", transportes: TODOS, cifrada: true });
  });

  it("sin toque con cuenta nueva se rechaza", () => {
    const p = planTraspasoNFC(textoPequeno, [], false, "cuenta_nueva");
    expect(p).toEqual({ ok: false, motivo: "sin_toque" });
  });

  it("sin transportes vivos no viaja", () => {
    const p = planTraspasoNFC(archivoGrande, [], true, "misma_cuenta");
    expect(p).toEqual({ ok: false, motivo: "sin_transporte" });
  });

  it("misma_cuenta no requiere toque para pequeños y funciona con transportes", () => {
    const p = planTraspasoNFC(textoPequeno, TODOS, false, "misma_cuenta");
    expect(p).toEqual({ ok: true, via: "nfc", transportes: [], cifrada: true });
  });

  it("misma_cuenta para archivo grande sin toque usa sesión si hay transportes", () => {
    const p = planTraspasoNFC(archivoGrande, TODOS, false, "misma_cuenta");
    expect(p).toEqual({ ok: true, via: "sesion", transportes: TODOS, cifrada: true });
  });
});