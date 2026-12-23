import { afterEach, describe, expect, it, vi } from "vitest";
import { crearPuente } from "@/lib/nativa/puente";
import { agregarElegidos, leerEntrantes, quitarEntrante } from "../entrada";
import { abrirConForma, formasPara, registrarFormasDeAbrir } from "../formas";
import { decidirVista, dondeAparece, MAX_VER_BYTES, mimeDeFirma, pareceTexto, plataformaDe } from "../logica";
import { abrirConNativo, TROZO } from "../nativo";

const bytes = (s: string) => new TextEncoder().encode(s);
const ver = (nombre: string, muestra: Uint8Array, extra: { mime?: string; bytes?: number } = {}) => decidirVista({ nombre, muestra, bytes: muestra.length, ...extra });

describe("qué visor toca", () => {
  it.each([
    ["foto.JPG", "image"], ["vídeo.mp4", "video"], ["tema.flac", "audio"], ["doc.pdf", "pdf"], ["pieza.glb", "model3d"],
  ])("%s → %s", (n, kind) => expect(ver(n, new Uint8Array([0, 1, 2]))).toMatchObject({ tipo: "visor", kind }));

  it.each([["notas.md", "markdown"], ["main.rs", "code"], ["datos.json", "code"], ["tabla.csv", "text"], ["LEEME", "text"], ["app.conf", "text"]])(
    "texto: %s → %s", (n, kind) => expect(ver(n, bytes("hola = 1\n"))).toMatchObject({ tipo: "visor", kind }));

  it("una página web nunca va al visor que ejecuta código con los permisos de StarSeed OS", () => {
    expect(ver("a.html", bytes("<script>1</script>")).tipo).toBe("pagina-aislada");
    expect(ver("sin-extension", bytes("<html>"), { mime: "text/html; charset=utf-8" }).tipo).toBe("pagina-aislada");
  });

  it("sin extensión decide por los primeros bytes", () => {
    expect(ver("descarga", bytes("%PDF-1.7 \0"))).toMatchObject({ kind: "pdf" });
    expect(mimeDeFirma(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe("image/png");
  });

  it("lo que no se puede ver lo dice: binario, HEIC, demasiado grande y .txt que no es texto", () => {
    const bin = new Uint8Array([77, 90, 0, 3]);
    expect(ver("juego.exe", bin).tipo).toBe("sin-visor");
    expect(ver("falso.txt", bin).tipo).toBe("sin-visor");
    expect(ver("IMG_1", new Uint8Array([0, 0, 0, 24, ...bytes("ftypheic")])).tipo).toBe("sin-visor");
    expect(ver("peli.mp4", bin, { bytes: MAX_VER_BYTES + 1 }).tipo).toBe("sin-visor");
  });

  it("una letra cortada al final de la muestra no convierte un texto en binario", () => {
    const cortado = bytes("aé").slice(0, 2);
    expect([pareceTexto(cortado), pareceTexto(cortado, true)]).toEqual([true, false]);
  });
});

it("sabe explicar dónde está la opción en cada sistema", () => {
  for (const ua of ["Windows NT 10.0", "Macintosh; Intel Mac OS X", "X11; Linux x86_64", "Linux; Android 14", "iPhone; CPU iPhone OS 17 like Mac OS X"]) {
    expect(dondeAparece(plataformaDe(ua))).toContain("StarSeed OS");
  }
});

describe("lectura desde la app", () => {
  const app = (contenido: Uint8Array, comoLista = false) => {
    const invoke = vi.fn(async (_c: string, a?: Record<string, unknown>) => {
      const t = contenido.slice(a!.desde as number, (a!.desde as number) + (a!.largo as number));
      return comoLista ? [...t] : t.buffer;
    });
    return { invoke, n: abrirConNativo(crearPuente({ core: { invoke } })) };
  };
  const ficha = (b: number) => ({ id: "x", nombre: "a.bin", ruta: "/a.bin", bytes: b, recibido_ms: 0, copia: false });

  it("junta los trozos sin perder ni un byte", async () => {
    const c = new Uint8Array(TROZO + 5).map((_, i) => i % 251);
    const f = await app(c).n.archivo(ficha(c.length), "application/x");
    expect(Buffer.compare(Buffer.from(await f.arrayBuffer()), Buffer.from(c))).toBe(0);
  });
  it("entiende el puente que manda los bytes como lista", async () => {
    expect((await app(new Uint8Array([9, 8]), true).n.archivo(ficha(2), "")).size).toBe(2);
  });
  it("un archivo cortado es un error, no un archivo a medias", async () => {
    await expect(app(new Uint8Array([1])).n.archivo(ficha(10), "")).rejects.toThrow(/cortó/);
  });
});

describe("lista y otras formas", () => {
  afterEach(() => registrarFormasDeAbrir(null));
  it("lo último queda arriba y se puede quitar", async () => {
    agregarElegidos([new File(["1"], "uno.txt")]);
    agregarElegidos([new File(["2"], "dos.txt")]);
    expect(leerEntrantes().map((a) => a.nombre)).toEqual(["dos.txt", "uno.txt"]);
    await quitarEntrante(leerEntrantes()[0].id);
    expect(leerEntrantes().map((a) => a.nombre)).toEqual(["uno.txt"]);
  });
  it("sin nadie registrado no hay formas, y un fallo ajeno no rompe la ventana", async () => {
    registrarFormasDeAbrir(null);
    expect(await formasPara({ nombre: "a.exe" })).toEqual([]);
    const f = { motor: "wine", titulo: "Wine", estado: "listo" as const, motivo: "" };
    registrarFormasDeAbrir({ formas: () => [f], abrir: async () => { throw new Error("sin sitio"); } });
    expect(await formasPara({ nombre: "a.exe" })).toEqual([f]);
    expect(await abrirConForma(f, { nombre: "a.exe" })).toEqual({ ok: false, motivo: "sin sitio" });
  });
  it("si el archivo sale del aparato, no se envía sin el sí de la persona", async () => {
    const abrir = vi.fn(async () => ({ ok: true }));
    registrarFormasDeAbrir({ formas: () => [], abrir });
    const base = { motor: "transmision", titulo: "Fusion", motivo: "" };
    const lejos = [
      { ...base, estado: "listo" as const, saleDelAparato: true },
      { ...base, estado: "en-otra-neurona" as const },
      { ...base, estado: "listo" as const, lugar: { tipo: "nodo" as const, id: "n1", nombre: "Taller" } },
    ];
    for (const f of lejos) expect((await abrirConForma(f, { nombre: "a.f3d" })).ok).toBe(false);
    expect(abrir).not.toHaveBeenCalled();
    expect((await abrirConForma(lejos[0], { nombre: "a.f3d" }, true)).ok).toBe(true);
    expect((await abrirConForma({ ...base, estado: "listo", lugar: { tipo: "aqui", id: "", nombre: "" } }, { nombre: "a.f3d" })).ok).toBe(true);
    expect(abrir).toHaveBeenCalledTimes(2);
  });
});
