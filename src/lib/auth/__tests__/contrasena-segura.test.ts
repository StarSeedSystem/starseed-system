import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MIN_CONTRASENA,
  problemasContrasena,
  sha1Hex,
  vecesEnRango,
  vecesFiltrada,
} from "../contrasena-segura";

// Vector público y conocido de SHA-1; no es la contraseña de nadie.
const ejemplo = "password";
const PREFIJO = "5BAA6";
const SUFIJO = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";
const CUERPO = [
  "0018A45C4D1DEF81644B54AB7F969B88D65:3",
  `${SUFIJO}:52256179`,
  "FFEE791CBAC0F6305CAF0CEE06BBE131160:12",
  "00000000000000000000000000000000AAA:0",
].join("\r\n");

afterEach(() => {
  vi.useRealTimers();
});

describe("problemasContrasena", () => {
  it("pide longitud con 9 caracteres y acepta el mínimo", () => {
    expect(MIN_CONTRASENA).toBe(10);
    expect(problemasContrasena("abcdefg12")).toEqual(["Usa al menos 10 caracteres."]);
    expect(problemasContrasena("abcdefgh12")).toEqual([]);
  });

  it("pide mezclar si faltan cifras o faltan letras", () => {
    expect(problemasContrasena("abcdefghijkl")).toEqual(["Mezcla letras y números."]);
    expect(problemasContrasena("123456789012")).toEqual(["Mezcla letras y números."]);
  });

  it("devuelve los dos problemas a la vez", () => {
    expect(problemasContrasena("")).toEqual([
      "Usa al menos 10 caracteres.",
      "Mezcla letras y números.",
    ]);
  });

  it("acepta letras con acento y de otros alfabetos", () => {
    expect(problemasContrasena("áéíóúñüç12")).toEqual([]);
    expect(problemasContrasena("звездочка7")).toEqual([]);
  });
});

describe("sha1Hex", () => {
  it("da el vector conocido en mayúsculas", async () => {
    expect(await sha1Hex(ejemplo)).toBe(PREFIJO + SUFIJO);
  });
});

describe("vecesEnRango", () => {
  it("encuentra el sufijo sin distinguir mayúsculas", () => {
    expect(vecesEnRango(CUERPO, SUFIJO)).toBe(52256179);
    expect(vecesEnRango(CUERPO, SUFIJO.toLowerCase())).toBe(52256179);
    expect(vecesEnRango(CUERPO, "FFEE791CBAC0F6305CAF0CEE06BBE131160")).toBe(12);
  });

  it("da 0 con el relleno, con un sufijo ausente y con un cuerpo vacío", () => {
    expect(vecesEnRango(CUERPO, "00000000000000000000000000000000AAA")).toBe(0);
    expect(vecesEnRango(CUERPO, "ABCDEF")).toBe(0);
    expect(vecesEnRango("", SUFIJO)).toBe(0);
  });
});

describe("vecesFiltrada", () => {
  it("envía solo el prefijo, con relleno, y devuelve las veces", async () => {
    const pedir = vi.fn<typeof fetch>(async () => new Response(CUERPO, { status: 200 }));
    expect(await vecesFiltrada(ejemplo, pedir)).toBe(52256179);

    expect(pedir).toHaveBeenCalledTimes(1);
    const [url, opciones] = pedir.mock.calls[0];
    expect(String(url).endsWith(`/range/${PREFIJO}`)).toBe(true);
    expect(String(url)).not.toContain(SUFIJO);
    expect(new Headers(opciones?.headers).get("Add-Padding")).toBe("true");
    expect(JSON.stringify(opciones)).not.toContain(SUFIJO);
  });

  it("da 0 si la contraseña no está en el rango", async () => {
    expect(await vecesFiltrada("otra frase 2026", async () => new Response(CUERPO))).toBe(0);
  });

  it("da null si la red falla o el estado no es 200", async () => {
    const sinRed: typeof fetch = async () => {
      throw new TypeError("sin red");
    };
    expect(await vecesFiltrada(ejemplo, sinRed)).toBeNull();
    expect(await vecesFiltrada(ejemplo, async () => new Response("", { status: 503 }))).toBeNull();
  });

  it("corta a los 4 segundos y da null", async () => {
    vi.useFakeTimers();
    let avisar: () => void = () => {};
    const pedido = new Promise<void>((listo) => {
      avisar = listo;
    });
    const colgado: typeof fetch = (_url, opciones) =>
      new Promise((_resolver, rechazar) => {
        opciones?.signal?.addEventListener("abort", () => rechazar(new Error("cortado")));
        avisar();
      });
    const resultado = vecesFiltrada(ejemplo, colgado);
    await pedido;
    await vi.advanceTimersByTimeAsync(4000);
    expect(await resultado).toBeNull();
  });
});
