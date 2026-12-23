import { describe, expect, it } from "vitest";
import { convieneVelar, crearAvisoDespierto } from "../despierto";

function aviso(contesta: boolean | null, android = true) {
  const dicho: Array<[boolean, boolean]> = [];
  let t = 1_000_000;
  const decir = crearAvisoDespierto({ android: () => android, ahora: () => t, decir: async (a, u) => (dicho.push([a, u]), contesta) });
  return { decir, dicho, pasan: (ms: number) => (t += ms) };
}

describe("INT1222-R · compartir con la pantalla apagada", () => {
  it("solo se vela si presta su internet y le queda batería", () => {
    expect(convieneVelar(false, { bateria: 1, cargando: true })).toBe(false);
    expect(convieneVelar(true, { bateria: 0.1, cargando: true })).toBe(true);
    expect(convieneVelar(true, { bateria: 0.29, cargando: false })).toBe(false);
    expect(convieneVelar(true, { bateria: 0.3, cargando: false })).toBe(true);
    expect(convieneVelar(true, { bateria: null, cargando: false })).toBe(true);
  });

  it("avisa al cambiar y lo renueva cada minuto, antes de que caduque en la app", async () => {
    const a = aviso(true);
    expect(await a.decir(true, false)).toBe("sigue");
    a.pasan(8_000);
    await a.decir(true, false);
    expect(a.dicho).toEqual([[true, false]]);
    a.pasan(52_000);
    await a.decir(true, false);
    expect(a.dicho).toHaveLength(2);
    a.pasan(1_000);
    await a.decir(false, false);
    a.pasan(600_000);
    await a.decir(false, false);
    expect(a.dicho.slice(2)).toEqual([[false, false]]);
  });

  it("sigue en uso dos minutos después del último túnel: entre un archivo y otro no hay ninguno", async () => {
    const a = aviso(true);
    await a.decir(true, true);
    a.pasan(119_000);
    await a.decir(true, false);
    a.pasan(2_000);
    await a.decir(true, false);
    expect(a.dicho).toEqual([[true, true], [true, true], [true, false]]);
  });

  it("una app que aún no conoce el aviso lo dice una vez y no se insiste", async () => {
    const a = aviso(null);
    expect(await a.decir(true, false)).toBe("puede-parar");
    a.pasan(600_000);
    expect(await a.decir(true, true)).toBe("puede-parar");
    expect(a.dicho).toHaveLength(1);
  });

  it("fuera de Android ni pregunta; y si la app contesta que no hace falta, no se enseña nada", async () => {
    const mac = aviso(true, false);
    expect(await mac.decir(true, true)).toBeNull();
    expect(mac.dicho).toEqual([]);
    expect(await aviso(false).decir(true, true)).toBeNull();
  });
});
