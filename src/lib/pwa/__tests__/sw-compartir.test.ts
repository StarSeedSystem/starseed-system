/** ABR1223 · «Compartir» con la app web instalada: el archivo se queda en el aparato y nunca sale a la red. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CACHE_COMPARTIDO, PREFIJO_COMPARTIDO } from "@/lib/abrir-con/entrada";
import { montarSW } from "./sw-entorno-prueba";

const montar = () => montarSW({ servidor: () => new Response("no", { status: 500 }) });
const manifiesto = JSON.parse(readFileSync(join(process.cwd(), "public/manifest.webmanifest"), "utf8"));

describe("compartir con StarSeed OS (share_target)", () => {
  it("guarda el archivo tal cual, abre la ventana y no hace ninguna petición", async () => {
    const sw = montar();
    const f = new FormData();
    f.append("archivos", new File([new Uint8Array([1, 0, 255])], "año nuevo.bin", { type: "application/x-raro" }));
    const r = await sw.pedir(manifiesto.share_target.action, { metodo: "POST", modo: "navigate", cuerpo: f });
    expect([r?.status, r?.headers.get("location")]).toEqual([303, "/abrir-con?compartido=1"]);
    expect(sw.estado.llamadas).toHaveLength(0);
    const c = await sw.caches.open(CACHE_COMPARTIDO);
    expect(c.urls()).toHaveLength(1);
    expect(c.urls()[0].startsWith(PREFIJO_COMPARTIDO)).toBe(true);
    const g = (await c.match(c.urls()[0]))!;
    expect(decodeURIComponent(g.headers.get("x-nombre")!)).toBe("año nuevo.bin");
    expect([...new Uint8Array(await g.arrayBuffer())]).toEqual([1, 0, 255]);
  });

  it("un texto o enlace compartido llega como archivo de texto", async () => {
    const sw = montar();
    const f = new FormData();
    f.append("url", "https://ejemplo.org/a");
    await sw.pedir("/abrir-con/recibir", { metodo: "POST", modo: "navigate", cuerpo: f });
    const c = await sw.caches.open(CACHE_COMPARTIDO);
    expect(await (await c.match(c.urls()[0]))!.text()).toBe("https://ejemplo.org/a");
  });

  it("lo que espera sobrevive a una actualización y los demás POST pasan de largo", async () => {
    const sw = montar();
    await sw.caches.open(CACHE_COMPARTIDO);
    await sw.ciclo("activate");
    expect(await sw.caches.keys()).toContain(CACHE_COMPARTIDO);
    expect(await sw.pedir("/login", { metodo: "POST", modo: "navigate", cuerpo: "x" })).toBeNull();
    expect(await sw.pedir("/abrir-con/recibir", { metodo: "POST", cuerpo: "x" })).toBeNull();
  });
});

describe("manifiesto", () => {
  it("abre archivos y recibe lo compartido", () => {
    expect(manifiesto.file_handlers[0].action).toBe("/abrir-con");
    const ext = Object.values(manifiesto.file_handlers[0].accept as Record<string, string[]>).flat();
    expect(new Set(ext).size).toBe(ext.length);
    expect(ext.every((e) => /^\.[a-z0-9]+$/.test(e))).toBe(true);
    expect(manifiesto.share_target.params.files[0].name).toBe("archivos");
  });
});
