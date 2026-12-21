// @vitest-environment jsdom
/**
 * CUR1221D — El cursor StarSeed fuera de StarSeed: escenas por papel, .cur/.ani
 * (leídos de vuelta con el lector de CUR1221C), Xcursor, .cape y los ZIP por sistema.
 */
import { describe, expect, it, vi } from "vitest";

import { leerArchivoCursor, leerIco } from "@/lib/desktop/cursores/formatos";
import { codificarPng } from "@/lib/desktop/cursores/png";
import { CUADROS_PAPEL, PAPELES, puntaDe, svgEscena } from "../escenas";
import { escribirAni, escribirCape, escribirCur, escribirXcursor, escribirZip, leerZip, type ImagenCursor } from "../escritores";
import { ARCHIVO_WINDOWS, IDS_MAC, NOMBRES_X, ORDEN_ESQUEMA_WINDOWS, armarPaquete, infWindows, sistemaDe, type Rasterizador } from "../paquete";

/** Rasterizador de prueba: opaco donde cae el dibujo (x < ancho), con un tono por SVG. */
const falso: Rasterizador = async (svg, ancho, _alto, lado) => {
    let h = 0;
    for (let i = 0; i < svg.length; i += 7) h = (h * 31 + svg.charCodeAt(i)) & 255;
    const rgba = new Uint8Array(lado * lado * 4);
    for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
        const o = (y * lado + x) * 4;
        if (x < ancho) { rgba[o] = h; rgba[o + 1] = 200; rgba[o + 2] = 100; rgba[o + 3] = 128; }
    }
    return rgba;
};

async function img(lado: number, hx = 1, hy = 2): Promise<ImagenCursor> {
    const rgba = await falso("x", lado, lado, lado);
    return { lado, rgba, png: codificarPng(lado, lado, rgba), hx, hy };
}

describe("escenas del cursor del sistema", () => {
    it("cada papel enciende solo sus piezas", () => {
        const normal = svgEscena("normal", 0, 32);
        expect(normal).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"[^>]*><style>/);
        expect(normal).not.toContain(".c-orbita{display:inline");
        expect(svgEscena("texto", 0, 32)).toContain(".c-flecha-cuerpo{display:none}.c-texto{display:inline}");
        expect(svgEscena("no", 0, 32)).toContain(".c-tachado{display:inline}");
        expect(svgEscena("precision", 0, 32)).toMatch(/s-insignia.*<\/g><\/svg>$/);
        expect(svgEscena("ayuda", 0, 32)).toMatch(/s-insignia.*<\/g><\/svg>$/);
        expect(normal).not.toContain("s-insignia");
    });

    it("«ocupado» gira la órbita y parpadea a mitad de vuelta", () => {
        expect(CUADROS_PAPEL.espera).toBe(12);
        expect(svgEscena("espera", 0, 32)).toContain("rotate(0deg)");
        expect(svgEscena("espera", 3, 32)).toContain("rotate(90deg)");
        expect(svgEscena("espera", 0, 32)).not.toContain("scaleY");
        expect(svgEscena("espera", 6, 32)).toContain(".c-psup{display:inline;transform:scaleY(1)");
    });

    it("la punta cae dentro del lienzo; en texto, en el centro de la viga", () => {
        for (const lado of [24, 32, 64, 128]) for (const p of PAPELES) {
            const t = puntaDe(p, lado);
            expect(t.x).toBeGreaterThanOrEqual(0); expect(t.x).toBeLessThan(lado);
            expect(t.y).toBeGreaterThanOrEqual(0); expect(t.y).toBeLessThan(lado);
        }
        expect(puntaDe("texto", 64)).not.toEqual(puntaDe("normal", 64));
    });
});

describe("escritores", () => {
    it(".cur con varias medidas se lee de vuelta con su punta", async () => {
        const cur = escribirCur([await img(32, 3, 4), await img(48, 5, 6), await img(64, 7, 8)]);
        const leido = leerIco(cur);
        expect(leido).toMatchObject({ ancho: 64, alto: 64, hx: 7, hy: 8 });
    });

    it(".ani se lee de vuelta como animado de 12 cuadros a 100 ms", async () => {
        const cuadros = await Promise.all(Array.from({ length: 12 }, async () => escribirCur([await img(32, 2, 2)])));
        const r = leerArchivoCursor(escribirAni(cuadros, 6), "espera.ani");
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.cursor.formato).toBe("ani");
        expect(r.cursor.frames).toHaveLength(12);
        expect(r.cursor.msPorFrame).toBe(100);
        expect([r.cursor.hx, r.cursor.hy]).toEqual([2, 2]);
    });

    it("Xcursor: cabecera, tabla y píxeles ARGB premultiplicados", async () => {
        const x = escribirXcursor([{ imagen: await img(24, 1, 2), msRetraso: 0 }, { imagen: await img(32, 3, 4), msRetraso: 100 }]);
        const v = new DataView(x.buffer);
        expect(String.fromCharCode(...x.subarray(0, 4))).toBe("Xcur");
        expect(v.getUint32(12, true)).toBe(2);
        const pos = v.getUint32(16 + 12 + 8, true);
        expect(v.getUint32(pos + 4, true)).toBe(0xfffd0002);
        expect([v.getUint32(pos + 16, true), v.getUint32(pos + 24, true), v.getUint32(pos + 28, true), v.getUint32(pos + 32, true)]).toEqual([32, 3, 4, 100]);
        // Primer píxel: r=h, g=200, b=100, a=128 → BGRA premultiplicado.
        expect([x[pos + 36 + 1], x[pos + 36 + 2], x[pos + 36 + 3]]).toEqual([Math.round(200 * 128 / 255), expect.any(Number), 128]);
        expect(x[pos + 36]).toBe(Math.round(100 * 128 / 255));
    });

    it(".cape es un plist válido con los alias de macOS 26", () => {
        const cape = escribirCape({
            nombre: "StarSeed", autor: "A & B", identificador: "os.starseed.cursor",
            cursores: [{ ids: IDS_MAC.normal, puntos: 32, hx: 1.5, hy: 2, cuadros: 12, segundosPorCuadro: 0.1, representaciones: [new Uint8Array([1, 2, 3])] }],
        });
        const doc = new DOMParser().parseFromString(cape, "application/xml");
        expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
        expect(cape).toContain("<key>com.apple.coregraphics.ArrowS</key>");
        expect(cape).toContain("<string>A &amp; B</string>");
        expect(cape).toContain("<key>FrameCount</key><integer>12</integer>");
        expect(cape).toContain("<data>AQID</data>");
    });

    it("ZIP: ida y vuelta con nombres UTF-8", () => {
        const zip = escribirZip([{ ruta: "StarSeed/LEEME.txt", datos: "señala" }, { ruta: "a.bin", datos: new Uint8Array([9, 8, 7]) }]);
        const leido = leerZip(zip);
        expect(new TextDecoder().decode(leido.get("StarSeed/LEEME.txt"))).toBe("señala");
        expect([...leido.get("a.bin")!]).toEqual([9, 8, 7]);
        const v = new DataView(zip.buffer);
        expect(v.getUint32(zip.length - 22, true)).toBe(0x06054b50);
        expect(v.getUint16(zip.length - 22 + 10, true)).toBe(2);
    });
});

describe("paquetes por sistema", () => {
    it("Windows: un archivo por papel, .ani para los animados y un esquema de 15 entradas", async () => {
        const r = vi.fn(falso);
        const { nombre, bytes } = await armarPaquete("windows", r);
        expect(nombre).toBe("cursor-starseed-windows.zip");
        const z = leerZip(bytes);
        for (const p of PAPELES) expect(z.has(`StarSeed/${ARCHIVO_WINDOWS[p]}`)).toBe(true);
        const ani = leerArchivoCursor(z.get("StarSeed/espera.ani")!, "espera.ani");
        expect(ani.ok && ani.cursor.frames?.length).toBe(12);
        const inf = new TextDecoder().decode(z.get("StarSeed/instalar.inf"));
        expect(inf).toBe(infWindows());
        const esquema = /Schemes","%SCHEME_NAME%",,"([^"]*)"/.exec(inf)![1].split(",");
        expect(esquema).toHaveLength(ORDEN_ESQUEMA_WINDOWS.length);
        expect(esquema[0]).toBe("%10%\\%CUR_DIR%\\normal.cur");
        expect(esquema[8]).toBe("");
        expect(inf).toContain("\r\n");
        expect(z.has("StarSeed/LEEME.txt")).toBe(true);
    });

    it("Linux: tema Xcursor con su instalador y los alias como enlaces", async () => {
        const z = leerZip((await armarPaquete("linux", falso)).bytes);
        for (const p of PAPELES) expect(String.fromCharCode(...z.get(`StarSeed/cursors/${NOMBRES_X[p][0]}`)!.subarray(0, 4))).toBe("Xcur");
        const sh = new TextDecoder().decode(z.get("StarSeed/instalar.sh"));
        expect(sh).toContain("ln -sf default left_ptr");
        expect(sh).toContain("ln -sf text xterm");
        expect(sh).not.toMatch(/sudo|rm -rf/);
        expect(new TextDecoder().decode(z.get("StarSeed/index.theme"))).toContain("Name=StarSeed");
    });

    it("macOS: una capa de Mousecape con 1x y 2x", async () => {
        const z = leerZip((await armarPaquete("macos", falso)).bytes);
        const cape = new TextDecoder().decode(z.get("StarSeed/StarSeed.cape"));
        expect(cape).toContain("com.apple.coregraphics.IBeamS");
        expect(cape.match(/<key>Representations<\/key><array><data>[^<]+<\/data><data>[^<]+<\/data><\/array>/g)?.length)
            .toBe(PAPELES.reduce((t, p) => t + IDS_MAC[p].length, 0));
        expect(new TextDecoder().decode(z.get("StarSeed/LEEME.txt"))).toContain("Mousecape");
    });

    it("si el rasterizador devuelve otra medida, avisa en vez de armar algo roto", async () => {
        await expect(armarPaquete("linux", async () => new Uint8Array(4))).rejects.toThrow(/rasterizador/);
    });

    it("reconoce el sistema del aparato", () => {
        expect(sistemaDe("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
        expect(sistemaDe("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)")).toBe("macos");
        expect(sistemaDe("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
        expect(sistemaDe("Mozilla/5.0 (Linux; Android 14)")).toBeNull();
        expect(sistemaDe("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBeNull();
    });
});
