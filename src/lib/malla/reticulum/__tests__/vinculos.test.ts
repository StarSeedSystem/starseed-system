import { describe, expect, it } from "vitest";
import { fpOf } from "@/ai/astraura/mesh/mesh-identity";
import { abrirTrama, envolver } from "@/lib/malla/conectores/motor-reticulum";
import { crearVinculosReticulum, leerQrReticulum, MAX_VINCULOS, textoQrReticulum } from "../vinculos";

const A = "00112233445566778899aabbccddeeff";
const B = "ffeeddccbbaa99887766554433221100";
const qr = (hex: string) => `starseed-rns:1:${hex}`;
const LUNA = { neuronDeviceId: "neurona-luna", uid: "cuenta-luna" };
const SOL = { neuronDeviceId: "neurona-sol", uid: "cuenta-sol" };
const PUB_LUNA: JsonWebKey = { kty: "EC", crv: "P-256", x: "luna-x", y: "luna-y" };
const PUB_SOL: JsonWebKey = { kty: "EC", crv: "P-256", x: "sol-x", y: "sol-y" };

function almacenFalso(valor: string | null = null, persiste = true) {
  return { leer: () => valor, guardar: (_: string, v: string) => { if (persiste) valor = v; return persiste; } };
}

async function escenario() {
  const [luna, sol] = [{ fp: await fpOf(PUB_LUNA), pub: PUB_LUNA }, { fp: await fpOf(PUB_SOL), pub: PUB_SOL }];
  const aparatoDe = (fp: string) => (fp === luna.fp ? LUNA : fp === sol.fp ? SOL : null);
  const almacen = almacenFalso();
  return { luna, sol, aparatoDe, almacen, v: crearVinculosReticulum(almacen) };
}

describe("código QR de la dirección Reticulum", () => {
  it("lleva solo la versión y la dirección, y se vuelve a leer", () => {
    expect(textoQrReticulum(A)).toBe(`starseed-rns:1:${A}`);
    expect(leerQrReticulum(qr(A))).toBe(A);
    expect(leerQrReticulum(qr(A.toUpperCase()))).toBe(A);
    expect(textoQrReticulum("no es una dirección")).toBeNull();
  });

  it("devuelve null ante cualquier otra cosa", () => {
    const malos: unknown[] = [
      null, undefined, 7, {}, "", A, `starseed-rns:2:${A}`, qr(`${A}0`), qr(A.slice(1)), ` ${qr(A)}`,
      `${qr(A)}\n`, `${qr(A)}:Luna`, qr(`${A.slice(1)}g`), `https://x.org/?q=${qr(A)}`,
    ];
    for (const m of malos) expect(leerQrReticulum(m)).toBeNull();
  });
});

describe("vínculo por código QR", () => {
  it("solo entra si la persona lo confirma, y se conserva al volver a abrir", async () => {
    const { v, almacen } = await escenario();
    expect(v.porQr(qr(A), LUNA, false)).toBe("rechazado");
    expect(v.mapa()).toEqual({});
    expect(v.porQr(qr(A), LUNA, true)).toBe("vinculado");
    expect(crearVinculosReticulum(almacen).mapa()).toEqual({ [A]: LUNA });
  });

  it("no acepta un QR ajeno, un destino vacío ni la difusión", async () => {
    const { v } = await escenario();
    expect(v.porQr("otra cosa", LUNA, true)).toBe("rechazado");
    expect(v.porQr(qr(A), {}, true)).toBe("rechazado");
    expect(v.porQr(qr(A), { difusion: true }, true)).toBe("rechazado");
    expect(v.mapa()).toEqual({});
  });

  it("completa un vínculo del mismo aparato sin perder lo que ya sabía", async () => {
    const { v } = await escenario();
    v.porQr(qr(A), { uid: LUNA.uid }, true);
    expect(v.porQr(qr(A), { neuronDeviceId: LUNA.neuronDeviceId, uid: LUNA.uid }, true)).toBe("vinculado");
    expect(v.mapa()).toEqual({ [A]: LUNA });
  });
});

describe("vínculo por mensaje sellado", () => {
  it("liga la dirección al aparato conocido que firmó; repetido no cambia nada", async () => {
    const { v, luna, aparatoDe } = await escenario();
    expect(await v.porMensajeSellado({ texto: qr(A), firmante: luna }, aparatoDe)).toBe("vinculado");
    expect(await v.porMensajeSellado({ texto: qr(A), firmante: luna }, aparatoDe)).toBe("ya-estaba");
    expect(v.mapa()).toEqual({ [A]: LUNA });
  });

  it("rechaza una trama sin firmante, la huella de otro con clave propia y al desconocido", async () => {
    const { v, luna, sol, aparatoDe } = await escenario();
    const trama = abrirTrama(envolver(new Uint8Array(16).fill(1), qr(A))); // trae dirección de vuelta: no prueba nada
    expect(await v.porMensajeSellado({ texto: trama?.datos, firmante: null }, aparatoDe)).toBe("rechazado");
    expect(await v.porMensajeSellado({ texto: qr(A), firmante: { fp: luna.fp, pub: PUB_SOL } }, aparatoDe)).toBe("rechazado");
    expect(await v.porMensajeSellado({ texto: qr(A), firmante: sol }, () => null)).toBe("rechazado");
    expect(v.mapa()).toEqual({});
  });

  it("nadie se queda con la dirección ya vinculada a otro aparato", async () => {
    const { v, sol, aparatoDe } = await escenario();
    v.porQr(qr(A), LUNA, true);
    expect(await v.porMensajeSellado({ texto: qr(A), firmante: sol }, aparatoDe)).toBe("ocupado");
    expect(v.porQr(qr(A), SOL, true)).toBe("ocupado");
    expect(v.mapa()).toEqual({ [A]: LUNA });
  });
});

describe("quitar y guardar", () => {
  it("lo quitado no vuelve por un mensaje repetido, solo con un QR confirmado", async () => {
    const { v, luna, aparatoDe } = await escenario();
    await v.porMensajeSellado({ texto: qr(A), firmante: luna }, aparatoDe);
    v.porQr(qr(B), SOL, true);
    expect([v.quitar(A), v.quitar(A), v.quitar("constructor")]).toEqual([true, false, false]);
    expect(await v.porMensajeSellado({ texto: qr(A), firmante: luna }, aparatoDe)).toBe("quitado");
    expect(v.mapa()).toEqual({ [B]: SOL });
    expect(v.porQr(qr(A), LUNA, true)).toBe("vinculado");
  });

  it("descarta lo guardado que no vale y dice si no se pudo guardar", () => {
    const sucio = JSON.stringify({ vinculos: { [A]: { ...LUNA, difusion: true, nombre: "x" }, corta: SOL, [B]: {} }, quitadas: [3] });
    expect(crearVinculosReticulum(almacenFalso(sucio)).mapa()).toEqual({ [A]: LUNA });
    for (const roto of ["{", "null", "[]", '{"vinculos":7}']) expect(crearVinculosReticulum(almacenFalso(roto)).mapa()).toEqual({});
    expect(crearVinculosReticulum(almacenFalso(null, false)).porQr(qr(A), LUNA, true)).toBe("sin-guardar");
  });

  it("tiene un tope de vínculos", () => {
    const v = crearVinculosReticulum(almacenFalso());
    const n = (i: number) => qr(i.toString(16).padStart(32, "0"));
    for (let i = 0; i < MAX_VINCULOS; i++) expect(v.porQr(n(i), LUNA, true)).toBe("vinculado");
    expect(v.porQr(n(MAX_VINCULOS), LUNA, true)).toBe("lleno");
  });
});
