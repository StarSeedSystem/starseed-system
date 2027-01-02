/** INT1222-AF · Con la ventana oculta, los relojes de la malla siguen a su hora. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { estadoRelojFondo, iniciarRelojFondo, sostenerPorTauri, type Despertador, type Relojes } from "../reloj-fondo";

/** El reloj del Worker va aparte (el de verdad); los de la página, cuando está oculta, solo suenan en los múltiplos de 32 s, también los puestos antes. */
type Id = ReturnType<typeof setTimeout>;
let cerrar: () => void = () => undefined;
function pagina() {
  let visible = true;
  let oye: () => void = () => undefined;
  const avisos: number[] = [];
  const puestos = new Map<Id, { toca: number; cada: number | null; fn: () => void }>();
  let n = 0;
  const latido = setInterval(() => {
    const t = Date.now();
    if (!visible && t % 32_000 !== 0) return;
    for (const [id, x] of puestos) {
      if (x.toca > t || !puestos.has(id)) continue;
      if (x.cada === null) puestos.delete(id);
      else x.toca = t + x.cada;
      x.fn();
    }
  }, 1);
  const poner = (fn: (...a: unknown[]) => void, ms: number, cada: number | null, a: unknown[]): Id => {
    const id = ++n as unknown as Id;
    puestos.set(id, { toca: Date.now() + ms, cada, fn: () => fn(...a) });
    return id;
  };
  const w: Relojes = {
    setTimeout: (fn, ms = 0, ...a) => poner(fn, ms, null, a),
    setInterval: (fn, ms = 0, ...a) => poner(fn, ms, Math.max(1, ms), a),
    clearTimeout: (id) => void puestos.delete(id as Id),
    clearInterval: (id) => void puestos.delete(id as Id),
  };
  cerrar = () => clearInterval(latido);
  const despertador = (avisar: () => void): Despertador => {
    let t: ReturnType<typeof setTimeout> | undefined;
    return {
      pedir: (ms) => {
        clearTimeout(t);
        if (ms !== null) t = setTimeout(() => (avisos.push(Date.now()), avisar()), ms);
      },
      cerrar: () => clearTimeout(t),
    };
  };
  const doc = {
    get visibilityState() { return visible ? "visible" : "hidden"; },
    addEventListener: (_: string, f: () => void) => void (oye = f),
    removeEventListener: () => void (oye = () => undefined),
  } as unknown as Document;
  return { w, avisos, doc, despertador, ver: (v: boolean) => { visible = v; oye(); } };
}

let quitar: () => void = () => undefined;
beforeEach(() => void vi.useFakeTimers({ now: 1_000 }));
afterEach(() => { quitar(); cerrar(); vi.useRealTimers(); });

describe("INT1222-AF · reloj de fondo", () => {
  it("sin él, una página oculta tarda hasta 32 s en cumplir una espera de 3 s", async () => {
    const p = pagina();
    p.ver(false);
    const fin = vi.fn();
    p.w.setTimeout(fin, 3_000);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fin).not.toHaveBeenCalled();
  });

  it("con él, las esperas se cumplen a su hora y una sola vez, también las que ya estaban puestas", async () => {
    const p = pagina();
    quitar = iniciarRelojFondo(p);
    const antes = vi.fn();
    const despues = vi.fn();
    p.w.setTimeout(antes, 10_000, "hola");
    await vi.advanceTimersByTimeAsync(1_000);
    p.ver(false);
    p.w.setTimeout(despues, 3_000);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(despues).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(antes.mock.calls).toEqual([["hola"]]);
    await vi.advanceTimersByTimeAsync(70_000);
    expect([antes, despues].map((f) => f.mock.calls.length)).toEqual([1, 1]);
    expect(estadoRelojFondo()).toEqual({ oculta: true, retrasoMaxMs: 0 });
  });

  it("un anuncio cada 10 s sigue saliendo cada 10 s, y al volver a la vista no se dobla", async () => {
    const p = pagina();
    quitar = iniciarRelojFondo(p);
    const anuncio = vi.fn();
    p.w.setInterval(anuncio, 10_000);
    p.ver(false);
    await vi.advanceTimersByTimeAsync(60_500);
    expect(anuncio).toHaveBeenCalledTimes(6);
    p.ver(true);
    await vi.advanceTimersByTimeAsync(21_000);
    expect(anuncio).toHaveBeenCalledTimes(8);
  });

  it("lo que se quita no corre, y uno puede quitar a otro que vencía a la vez", async () => {
    const p = pagina();
    quitar = iniciarRelojFondo(p);
    p.ver(false);
    const no = vi.fn();
    p.w.clearTimeout(p.w.setTimeout(no, 1_000));
    p.w.setTimeout(() => p.w.clearTimeout(otro), 2_000);
    const otro = p.w.setTimeout(no, 2_000);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(no).not.toHaveBeenCalled();
  });

  it("no gasta de más: lo que se repite muy deprisa baja a una vez por segundo y sin nada pendiente no hay avisos", async () => {
    const p = pagina();
    quitar = iniciarRelojFondo(p);
    const animacion = vi.fn();
    const id = p.w.setInterval(animacion, 16);
    p.ver(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(animacion.mock.calls.length).toBeLessThanOrEqual(11);
    p.w.clearInterval(id);
    await vi.advanceTimersByTimeAsync(2_000);
    const hasta = p.avisos.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(p.avisos.length).toBe(hasta);
  });

  it("lo de 15 s o más (latidos y sondeos a la nube) no se adelanta", async () => {
    const p = pagina();
    quitar = iniciarRelojFondo(p);
    const sondeo = vi.fn();
    p.w.setInterval(sondeo, 15_000);
    p.ver(false);
    await vi.advanceTimersByTimeAsync(64_500);
    expect(sondeo).toHaveBeenCalledTimes(2);
    expect(p.avisos).toEqual([]);
  });

  it("las esperas muy cortas encadenadas no pasan de 20 avisos por segundo", async () => {
    const p = pagina();
    quitar = iniciarRelojFondo(p);
    p.ver(false);
    let n = 0;
    const otra = (): void => void (n++, p.w.setTimeout(otra, 1));
    otra();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(n).toBeGreaterThan(80);
    expect(p.avisos.length).toBeLessThanOrEqual(101);
  });

  it("si una falla, las demás corren; y sin Worker todo queda como estaba", async () => {
    const p = pagina();
    quitar = iniciarRelojFondo(p);
    p.ver(false);
    const bien = vi.fn();
    const error = vi.fn();
    p.w.setTimeout(() => { throw new Error("ésta falla"); }, 1_000);
    p.w.setTimeout(bien, 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(bien).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(40_000).catch(error);
    expect(error).toHaveBeenCalledTimes(1);
    quitar();

    const q = pagina();
    quitar = iniciarRelojFondo({ ...q, doc: q.doc, despertador: () => null });
    q.ver(false);
    const tarde = vi.fn();
    q.w.setTimeout(tarde, 3_000);
    await vi.advanceTimersByTimeAsync(33_000);
    expect(tarde).toHaveBeenCalledTimes(1);
    expect(estadoRelojFondo()?.retrasoMaxMs).toBeGreaterThan(1_000);
  });

  it("al quitarlo, los relojes vuelven a ser los de la página y lo pendiente se cumple", async () => {
    const p = pagina();
    const original = p.w.setTimeout;
    quitar = iniciarRelojFondo(p);
    const f = vi.fn();
    p.w.setTimeout(f, 2_000);
    quitar();
    expect(p.w.setTimeout).toBe(original);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(f).toHaveBeenCalledTimes(1);
    expect(estadoRelojFondo()).toBeNull();
  });

  it("oculta, pide cada segundo que la app le hable; a la vista, nunca", async () => {
    const p = pagina();
    const sostener = vi.fn();
    quitar = iniciarRelojFondo({ w: p.w, doc: p.doc, despertador: p.despertador, sostener });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sostener).not.toHaveBeenCalled();
    p.ver(false);
    expect(sostener).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(40_500);
    expect(sostener.mock.calls.length).toBeGreaterThanOrEqual(40);
    p.ver(true);
    sostener.mockClear();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sostener).not.toHaveBeenCalled();
  });

  it("solo la app de la Mac se manda el aviso, y antes se pone a oírlo", () => {
    const ev = { listen: vi.fn(async () => undefined), emit: vi.fn(async () => undefined) };
    const con = (userAgent: string, event?: unknown): Window => ({ navigator: { userAgent }, __TAURI__: event ? { event } : undefined }) as unknown as Window;
    expect(sostenerPorTauri(con("Mozilla/5.0 (Linux; Android 15)", ev))).toBeUndefined();
    expect(sostenerPorTauri(con("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"))).toBeUndefined();
    sostenerPorTauri(con("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", ev))!();
    expect(ev.listen.mock.calls[0]).toEqual(["reloj-fondo", expect.any(Function)]);
    expect(ev.emit.mock.calls).toEqual([["reloj-fondo"]]);
  });
});
