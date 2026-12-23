import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardarUrl } from "@/lib/datos/puerta-a1-tipos";
import type { PostLocal } from "@/lib/malla/puerta/puente-local";
import { avisoDeVpn, crearVpnPropia, cuidarPuertaDatos, reglasConPuertaDatos, sitioPuertaDatos, type AjustesVpn, type EstadoVpnPropia, type Via } from "../vpn-propia";

const base = { disponible: true, encendida: false, perfiles: [{ id: "a" }], proxy: null };
const contesta = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status });

describe("la VPN propia vista desde la página", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("sin la app (web o versión anterior) lo dice y casi no vuelve a preguntar", async () => {
    const post = vi.fn(async () => contesta({}, 404));
    const v = crearVpnPropia(post as unknown as PostLocal);
    expect(v.estado()).toBeUndefined();
    const baja = v.suscribir(() => undefined);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(v.estado()).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
    baja();
  });

  it("se mantiene al día, un fallo suelto no borra lo sabido y al irse el último deja de preguntar", async () => {
    let r: () => Response = () => contesta(base);
    const post = vi.fn(async () => r());
    const v = crearVpnPropia(post as unknown as PostLocal);
    const cb = vi.fn();
    const baja = v.suscribir(cb);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(cb).toHaveBeenCalledTimes(1); // lo mismo dos veces no es una novedad
    r = () => { throw new Error("red"); };
    await vi.advanceTimersByTimeAsync(5_000);
    expect(v.estado()?.disponible).toBe(true);
    r = () => contesta({ ...base, encendida: true, proxy: 4000 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(v.estado()?.proxy).toBe(4000);
    baja();
    const n = post.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(post).toHaveBeenCalledTimes(n);
  });

  it("una orden devuelve lo suyo, no lo deja en el estado y explica el error", async () => {
    const post = vi.fn(async (_a: string, c?: BodyInit | null) => contesta(JSON.parse(String(c)).orden === "nodo" ? { ...base, guion: "secreto", nuevos: ["b"] } : { ...base, error: "Ese perfil ya no existe." }));
    const v = crearVpnPropia(post as unknown as PostLocal);
    expect((await v.orden("nodo", { punto: "x" })).guion).toBe("secreto");
    expect(JSON.stringify(v.estado())).not.toContain("secreto");
    await expect(v.orden("borrar", { id: "z" })).rejects.toThrow("Ese perfil ya no existe.");
  });
});

describe("por qué no se ve una página", () => {
  const con = (via: Via | null, p: { corte?: boolean; conectado?: boolean; encendida?: boolean; navegador?: string } = {}) => ({
    encendida: p.encendida ?? true,
    ajustes: { corte: p.corte ?? true, navegador: p.navegador ?? "todo" },
    perfiles: [{ estado: p.conectado ? "conectado" : "sin-respuesta" }],
    recientes: via ? [{ en: 1, host: "a.org", via, motivo: "" }] : [],
  }) as unknown as EstadoVpnPropia;
  const url = "https://a.org/x";

  it("lo dice cuando la corta la VPN o una regla suya", () => {
    expect(avisoDeVpn(con("vpn"), url)).toContain("Tu VPN no contesta");
    expect(avisoDeVpn(con(null), url)).toContain("Tu VPN no contesta");
    expect(avisoDeVpn(con("bloquear", { conectado: true }), url)).toContain("bloquea este sitio");
  });

  it("calla cuando la VPN no tiene que ver", () => {
    expect(avisoDeVpn(null, url)).toBeNull();
    expect(avisoDeVpn(con("vpn", { encendida: false }), url)).toBeNull();
    expect(avisoDeVpn(con("vpn", { conectado: true }), url)).toBeNull();
    expect(avisoDeVpn(con("vpn", { corte: false }), url)).toBeNull();
    expect(avisoDeVpn(con("directo"), url)).toBeNull();
    expect(avisoDeVpn(con(null, { navegador: "lista" }), url)).toBeNull();
    expect(avisoDeVpn(con("vpn"), "nada")).toBeNull();
  });
});

describe("la puerta de datos de StarSeed no depende de la VPN", () => {
  const sitio = "datos.203-0-113-7.sslip.io";
  const mia = { patron: "ejemplo.org", via: "bloquear" as const, perfil: null };
  const suya = { patron: sitio, via: "directo" as const, perfil: null };

  it("solo el sitio exacto, y se quita si la persona manda StarSeed por la VPN", () => {
    expect(reglasConPuertaDatos({ starseed: "directo", reglas: [mia] }, sitio)).toEqual([suya, mia]);
    expect(reglasConPuertaDatos({ starseed: "directo", reglas: [suya, mia] }, sitio)).toBeNull();
    expect(reglasConPuertaDatos({ starseed: "vpn", reglas: [suya, mia] }, sitio)).toEqual([mia]);
    expect(reglasConPuertaDatos({ starseed: "vpn", reglas: [mia] }, sitio)).toBeNull();
    expect(reglasConPuertaDatos({ starseed: "directo", reglas: [{ ...suya, via: "vpn" }] }, sitio)).toBeNull();
    expect(reglasConPuertaDatos({ starseed: "directo", reglas: [] }, null)).toBeNull();
  });

  it("lee el sitio guardado en el aparato", () => {
    const m = new Map<string, string>();
    const almacen = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    expect(sitioPuertaDatos(almacen, 1_000)).toBeNull();
    guardarUrl(almacen, `https://${sitio}`, 1_000);
    expect(sitioPuertaDatos(almacen, 2_000)).toBe(sitio);
  });

  it("la pone una vez y no insiste si la app no la guarda", async () => {
    vi.useFakeTimers();
    let ajustes = { starseed: "directo", reglas: [mia] } as unknown as AjustesVpn;
    let guarda = true;
    let vueltas = 0;
    const pedidas: unknown[] = [];
    const post = vi.fn(async (_a: string, c?: BodyInit | null) => {
      const o = JSON.parse(String(c));
      if (o.orden === "ajustes") { pedidas.push(o.ajustes); if (guarda) ajustes = { ...ajustes, ...o.ajustes }; }
      return contesta({ ...base, ajustes, nombreActivo: String(vueltas++) }); // cada vuelta trae una novedad
    });
    const baja = cuidarPuertaDatos(crearVpnPropia(post as unknown as PostLocal), () => sitio);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(pedidas).toEqual([{ reglas: [suya, mia] }]);
    baja();
    ajustes = { ...ajustes, reglas: [mia] };
    guarda = false;
    const otra = cuidarPuertaDatos(crearVpnPropia(post as unknown as PostLocal), () => sitio);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(pedidas).toHaveLength(2);
    otra();
    vi.useRealTimers();
  });
});
