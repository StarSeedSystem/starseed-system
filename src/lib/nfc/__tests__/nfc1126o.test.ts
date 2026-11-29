import { describe, it, expect, beforeAll } from "vitest";
import {
  TIPO_TARJETA_OFERTA,
  accionPrincipalPorTipo,
  crearTarjetaOferta,
  validarTarjetaOferta,
  firmarTarjetaOferta,
  verificarFirmaTarjetaOferta,
  caducada,
  esComercialNoSolicitada,
  marcarComercialNoSolicitada,
  puedeBloquearEmisor,
  __setCrypto,
  type TarjetaOferta,
} from "../tarjetas-oferta";

const PUB = "a".repeat(64);
const PRIV = "b".repeat(64);

// Firma de prueba determinista: no es Ed25519, solo ata la firma al contenido.
function huella(msg: Uint8Array): string {
  let h = 7;
  for (const b of msg) h = (h * 33 + b) >>> 0;
  return h.toString(16).padStart(128, "0");
}

beforeAll(() => {
  __setCrypto(
    (msg) => huella(msg),
    (msg, firma, pub) => firma === huella(msg) && pub === PUB,
  );
});

function base(extra: Partial<TarjetaOferta> = {}): Omit<TarjetaOferta, "firma"> {
  const r = crearTarjetaOferta({
    tipo: "evento",
    emisor: "neurona-ana",
    titulo: "  Círculo de música  ",
    contenido: { lugar: "Sala 2" },
    emitidaEn: 1_000,
    caducidad: 5_000,
  });
  if (!r.ok) throw new Error(r.errores.join(","));
  return { ...r.tarjeta, ...extra };
}

describe("ciclo crear → firmar → validar → recibir", () => {
  it("una tarjeta firmada pasa la validación con su clave pública", () => {
    const firmada = firmarTarjetaOferta(base(), PRIV);
    const r = validarTarjetaOferta(firmada, PUB, 2_000);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.tarjeta.titulo).toBe("Círculo de música");
      expect(accionPrincipalPorTipo(r.tarjeta.tipo)).toBe("registrar_entrada_evento");
    }
  });

  it("sobrevive al viaje por JSON sin perder la firma", () => {
    const firmada = firmarTarjetaOferta(base(), PRIV);
    const viaje: unknown = JSON.parse(JSON.stringify(firmada));
    expect(validarTarjetaOferta(viaje, PUB).ok).toBe(true);
  });

  it("rechaza si cambian el título o el contenido tras firmar", () => {
    const firmada = firmarTarjetaOferta(base(), PRIV);
    const r1 = validarTarjetaOferta({ ...firmada, titulo: "Otro" }, PUB);
    const r2 = validarTarjetaOferta({ ...firmada, contenido: { lugar: "Sala 9" } }, PUB);
    expect(r1).toEqual({ ok: false, motivo: "firma" });
    expect(r2).toEqual({ ok: false, motivo: "firma" });
  });

  it("rechaza una clave pública que no es la del emisor", () => {
    const firmada = firmarTarjetaOferta(base(), PRIV);
    expect(verificarFirmaTarjetaOferta(firmada, "c".repeat(64))).toBe(false);
  });
});

describe("marca comercial: va dentro de la firma", () => {
  it("quitar la marca comercial a una tarjeta firmada rompe la firma", () => {
    const marcada = firmarTarjetaOferta(marcarComercialNoSolicitada(base() as TarjetaOferta), PRIV);
    expect(verificarFirmaTarjetaOferta(marcada, PUB)).toBe(true);
    const limpia: TarjetaOferta = { ...marcada, marcaComercial: false };
    expect(verificarFirmaTarjetaOferta(limpia, PUB)).toBe(false);
  });

  it("solo una tarjeta marcada permite bloquear al emisor", () => {
    const t = base() as TarjetaOferta;
    expect(esComercialNoSolicitada(t)).toBe(false);
    expect(puedeBloquearEmisor(t)).toBe(false);
    expect(puedeBloquearEmisor(marcarComercialNoSolicitada(t))).toBe(true);
  });

  it("marcar no cambia la tarjeta original", () => {
    const t = base() as TarjetaOferta;
    marcarComercialNoSolicitada(t);
    expect(t.marcaComercial).toBe(false);
  });
});

describe("caducidad opcional", () => {
  it("el instante exacto de caducidad aún vale; un ms después no", () => {
    const t = base() as TarjetaOferta;
    expect(caducada(t, 5_000)).toBe(false);
    expect(caducada(t, 5_001)).toBe(true);
  });

  it("sin caducidad nunca caduca", () => {
    const { caducidad: _omitida, ...sin } = base();
    expect(caducada(sin as TarjetaOferta, Number.MAX_SAFE_INTEGER)).toBe(false);
  });

  it("validar con 'ahora' pasado de la caducidad dice 'caducada'", () => {
    const firmada = firmarTarjetaOferta(base(), PRIV);
    expect(validarTarjetaOferta(firmada, PUB, 9_000)).toEqual({ ok: false, motivo: "caducada" });
  });
});

describe("tipos del contrato §13", () => {
  it("cada tipo se puede crear y tiene una acción principal", () => {
    for (const tipo of TIPO_TARJETA_OFERTA) {
      const r = crearTarjetaOferta({ tipo, emisor: "e", titulo: "t", contenido: {}, emitidaEn: 1 });
      expect(r.ok).toBe(true);
      expect(accionPrincipalPorTipo(tipo).length).toBeGreaterThan(0);
    }
  });

  it("crear acumula todos los errores a la vez", () => {
    const r = crearTarjetaOferta({
      tipo: "nada" as never, emisor: "", titulo: " ", contenido: {}, emitidaEn: 10, caducidad: 5,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.length).toBe(4);
  });
});
