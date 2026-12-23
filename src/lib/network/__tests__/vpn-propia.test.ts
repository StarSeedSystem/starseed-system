import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PostLocal } from "@/lib/malla/puerta/puente-local";
import { crearVpnPropia } from "../vpn-propia";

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
