import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CADA_MS, COMANDO_LATIDO, iniciarLatido, SONDEO_GLOBAL } from "../latido-web";

function deps(nativa = true) {
  const llamadas: string[] = [];
  const temporizadores: Array<{ fn: () => void; ms: number }> = [];
  const parados: unknown[] = [];
  const global: Record<string, unknown> = {};
  let resolver: (() => void) | null = null;
  return {
    llamadas,
    temporizadores,
    parados,
    global,
    soltar: () => resolver?.(),
    d: {
      nativa: () => nativa,
      llamar: vi.fn((cmd: string) => {
        llamadas.push(cmd);
        return new Promise<void>((r) => (resolver = r));
      }),
      cada: (fn: () => void, ms: number) => {
        temporizadores.push({ fn, ms });
        return temporizadores.length;
      },
      parar: (id: unknown) => parados.push(id),
      global,
    },
  };
}

describe("latido de la página (AUT1129)", () => {
  it("fuera de la app nativa no hace nada", () => {
    const x = deps(false);
    const parar = iniciarLatido(x.d);
    parar();
    expect(x.llamadas).toEqual([]);
    expect(x.temporizadores).toEqual([]);
    expect(x.global[SONDEO_GLOBAL]).toBeUndefined();
  });

  it("late al montar, cada 15 s y publica el sondeo; al desmontar lo para y lo retira", async () => {
    const x = deps();
    const parar = iniciarLatido(x.d);
    expect(x.llamadas).toEqual([COMANDO_LATIDO]);
    expect(x.temporizadores).toHaveLength(1);
    expect(x.temporizadores[0].ms).toBe(CADA_MS);
    expect(CADA_MS).toBe(15_000);
    expect(typeof x.global[SONDEO_GLOBAL]).toBe("function");
    parar();
    expect(x.parados).toEqual([1]);
    expect(x.global[SONDEO_GLOBAL]).toBeUndefined();
  });

  it("una llamada colgada no apila otras; al contestar vuelve a latir", async () => {
    const x = deps();
    iniciarLatido(x.d);
    x.temporizadores[0].fn();
    (x.global[SONDEO_GLOBAL] as () => void)();
    expect(x.llamadas).toHaveLength(1);
    x.soltar();
    await new Promise((r) => setTimeout(r, 0));
    x.temporizadores[0].fn();
    expect(x.llamadas).toHaveLength(2);
  });

  it("si la llamada lanza, no rompe y sigue latiendo", async () => {
    const x = deps();
    let n = 0;
    x.d.llamar = vi.fn(() => {
      n += 1;
      if (n === 1) throw new Error("puente roto");
      return Promise.reject(new Error("rechazo"));
    });
    expect(() => iniciarLatido(x.d)).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    x.temporizadores[0].fn();
    await new Promise((r) => setTimeout(r, 0));
    expect(n).toBe(2);
  });

  it("casa con Rust: el comando, su permiso, el guion de sondeo y el montaje en el layout raíz", () => {
    const raiz = process.cwd();
    const leer = (f: string) => {
      try {
        return readFileSync(join(raiz, f), "utf8");
      } catch {
        return null;
      }
    };
    const logica = leer("native/src-tauri/src/vigia_web_logica.rs");
    if (logica) {
      expect(logica).toContain(`window.${SONDEO_GLOBAL}`);
      expect(logica).toMatch(/pub const SIN_LATIDO_VISIBLE_MS: u64 = 75_000;/);
      expect(leer("native/src-tauri/src/vigia_web.rs")).toMatch(/pub fn web_latido\(/);
      expect(leer("native/src-tauri/build.rs")).toContain(`"${COMANDO_LATIDO}"`);
      expect(leer("native/src-tauri/capabilities/default.json")).toContain(`"allow-web-latido"`);
    }
    const layout = leer("src/app/layout.tsx")!;
    expect(layout).toMatch(/import \{ LatidoWeb \} from "@\/components\/nativa\/latido-web";/);
    expect(layout).toContain("<LatidoWeb />");
  });
});
