// @vitest-environment jsdom
/**
 * CUR1221C — Cursores propios: lectores de .cur/.ico/.ani/.svg/.png, paquete
 * `starseed.cursor` y almacén `starseed.cursores.propios.v1`.
 * Los archivos de prueba se construyen aquí, byte a byte, como los escribe Windows.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { base64ABytes, codificarPng, crc32 } from "../png";
import { detectarFormato, leerArchivoCursor, validarDataUrl } from "../formatos";
import {
    CLAVE_CURSORES_PROPIOS, MAX_PROPIOS, borrarCursorPropio, cssDePropio, guardarCursorPropio, idDePropio, importarArchivo,
    leerListaPropios, leerPaquete, listarCursoresPropios, opcionDePropio, paqueteATexto, paqueteDeCursor, paqueteDePreset, validarPropio,
} from "../propios";

/** Escribe enteros little endian en un array. */
function le(n: number, bytes: number): number[] {
    return Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255);
}

/** Un DIB de icono 32 bits (BGRA) de `lado`×`lado` con un píxel rojo opaco en (1,0) y el resto azul semitransparente. */
function dib32(lado: number): number[] {
    const cab = [...le(40, 4), ...le(lado, 4), ...le(lado * 2, 4), ...le(1, 2), ...le(32, 2), ...le(0, 4), ...le(0, 4), ...le(0, 4), ...le(0, 4), ...le(0, 4), ...le(0, 4)];
    const pix: number[] = [];
    for (let y = lado - 1; y >= 0; y--) for (let x = 0; x < lado; x++) {
        if (x === 1 && y === 0) pix.push(0, 0, 255, 255); else pix.push(255, 0, 0, 128);
    }
    const and = new Array(Math.ceil(lado / 32) * 4 * lado).fill(0);
    return [...cab, ...pix, ...and];
}

/** Un DIB de 1 bit (paleta negro/blanco) con la máscara AND marcando transparente la mitad derecha. */
function dib1(lado: number): number[] {
    const cab = [...le(40, 4), ...le(lado, 4), ...le(lado * 2, 4), ...le(1, 2), ...le(1, 2), ...le(0, 4), ...le(0, 4), ...le(0, 4), ...le(0, 4), ...le(2, 4), ...le(0, 4)];
    const paleta = [0, 0, 0, 0, 255, 255, 255, 0];
    const fila = Math.ceil(lado / 32) * 4;
    const xor: number[] = [], and: number[] = [];
    for (let y = 0; y < lado; y++) {
        const fx = new Array(fila).fill(0xff), fa = new Array(fila).fill(0);
        for (let x = lado / 2; x < lado; x++) fa[x >> 3] |= 1 << (7 - (x & 7));
        xor.push(...fx); and.push(...fa);
    }
    return [...cab, ...paleta, ...xor, ...and];
}

function cur(imagen: number[], lado: number, hx: number, hy: number, tipo = 2): Uint8Array {
    return Uint8Array.from([...le(0, 2), ...le(tipo, 2), ...le(1, 2), lado & 255, lado & 255, 0, 0, ...le(hx, 2), ...le(hy, 2), ...le(imagen.length, 4), ...le(22, 4), ...imagen]);
}

function trozo(id: string, datos: number[]): number[] {
    const pad = datos.length & 1 ? [0] : [];
    return [...[...id].map((c) => c.charCodeAt(0)), ...le(datos.length, 4), ...datos, ...pad];
}

function ani(frames: Uint8Array[], jiffies: number, seq?: number[]): Uint8Array {
    const anih = [...le(36, 4), ...le(frames.length, 4), ...le(seq?.length ?? frames.length, 4), ...le(0, 4), ...le(0, 4), ...le(0, 4), ...le(0, 4), ...le(jiffies, 4), ...le(seq ? 3 : 1, 4)];
    const fram = [..."fram"].map((c) => c.charCodeAt(0)).concat(...frames.map((f) => trozo("icon", [...f])));
    const cuerpo = [..."ACON"].map((c) => c.charCodeAt(0)).concat(trozo("anih", anih), seq ? trozo("seq ", seq.flatMap((s) => le(s, 4))) : [], trozo("LIST", fram));
    return Uint8Array.from([..."RIFF"].map((c) => c.charCodeAt(0)).concat(le(cuerpo.length, 4), cuerpo));
}

/** Decodifica el PNG que escribe `codificarPng` (zlib «stored») para mirar los píxeles. */
function pixelesPng(dataUrl: string): { ancho: number; alto: number; rgba: number[] } {
    const b = base64ABytes(dataUrl.split(",")[1])!;
    const v = new DataView(b.buffer, b.byteOffset);
    const ancho = v.getUint32(16), alto = v.getUint32(20);
    let o = 8; const idat: number[] = [];
    while (o < b.length) {
        const n = v.getUint32(o); const tipo = String.fromCharCode(...b.subarray(o + 4, o + 8));
        if (tipo === "IDAT") idat.push(...b.subarray(o + 8, o + 8 + n));
        o += 12 + n;
    }
    const crudo: number[] = []; let p = 2;
    while (p < idat.length - 4) { const fin = idat[p]; const n = idat[p + 1] | (idat[p + 2] << 8); crudo.push(...idat.slice(p + 5, p + 5 + n)); p += 5 + n; if (fin & 1) break; }
    const rgba: number[] = [];
    for (let y = 0; y < alto; y++) rgba.push(...crudo.slice(y * (ancho * 4 + 1) + 1, (y + 1) * (ancho * 4 + 1)));
    return { ancho, alto, rgba };
}

const SVG_FLECHA = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M2 2 L28 14 L16 17 L11 29 Z" fill="#00f0ff"/></svg>';
const enc = (s: string) => new TextEncoder().encode(s);

describe("png", () => {
    it("crc32 da el valor conocido de «IEND»", () => {
        expect(crc32(enc("IEND"))).toBe(0xae426082);
    });
    it("el PNG codificado se reconoce y conserva píxeles y medidas", () => {
        const rgba = Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 9, 9, 9, 9]);
        const png = codificarPng(2, 2, rgba);
        expect(detectarFormato(png)).toBe("png");
        const url = `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
        expect(validarDataUrl(url)).toEqual({ formato: "png", ancho: 2, alto: 2 });
        expect(pixelesPng(url).rgba).toEqual([...rgba]);
    });
});

describe("leerArchivoCursor", () => {
    it(".cur de 32 bits: punta, medidas y alfa propio", () => {
        const r = leerArchivoCursor(cur(dib32(32), 32, 5, 7), "Flecha_neón.cur");
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.cursor).toMatchObject({ formato: "cur", ancho: 32, alto: 32, hx: 5, hy: 7, nombre: "Flecha neón" });
        const { rgba } = pixelesPng(r.cursor.imagen!);
        expect(rgba.slice(4, 8)).toEqual([255, 0, 0, 255]); // (1,0) rojo opaco, arriba del todo
        expect(rgba.slice(0, 4)).toEqual([0, 0, 255, 128]);
    });
    it(".cur de 1 bit usa la paleta y la máscara AND para la transparencia", () => {
        const r = leerArchivoCursor(cur(dib1(16), 16, 0, 0), "viejo.cur");
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const { rgba } = pixelesPng(r.cursor.imagen!);
        expect(rgba.slice(0, 4)).toEqual([255, 255, 255, 255]);
        expect(rgba[(15) * 4 + 3]).toBe(0); // mitad derecha transparente
    });
    it(".ico se lee con la punta en 0,0", () => {
        const r = leerArchivoCursor(cur(dib32(16), 16, 3, 3, 1), "icono.ico");
        expect(r.ok && r.cursor.formato).toBe("ico");
        expect(r.ok && [r.cursor.hx, r.cursor.hy]).toEqual([0, 0]);
    });
    it(".ani: cuadros en el orden de «seq » y velocidad en 1/60 s", () => {
        const a = cur(dib32(16), 16, 2, 2), b = cur(dib1(16), 16, 2, 2);
        const r = leerArchivoCursor(ani([a, b], 6, [1, 0, 1]), "reloj.ani");
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.cursor.frames).toHaveLength(3);
        expect(r.cursor.msPorFrame).toBe(100);
        expect(r.cursor.frames![0]).toBe(r.cursor.frames![2]);
        expect(r.cursor.frames![0]).not.toBe(r.cursor.frames![1]);
        expect([r.cursor.hx, r.cursor.hy]).toEqual([2, 2]);
    });
    it("SVG: se sanea y se le quita lo peligroso", () => {
        const r = leerArchivoCursor(enc(SVG_FLECHA.replace("<path", '<script>alert(1)</script><path onclick="x()"')), "flecha.svg");
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.cursor.svg).not.toMatch(/script|onclick/);
        expect(r.cursor.avisos.join(" ")).toMatch(/quitó/);
    });
    it("rechaza lo que no es cursor, lo vacío, lo enorme y lo dañado", () => {
        expect(leerArchivoCursor(enc("hola"), "x.cur").ok).toBe(false);
        expect(leerArchivoCursor(new Uint8Array(0), "x.cur").ok).toBe(false);
        expect(leerArchivoCursor(new Uint8Array(600 * 1024), "x.cur").ok).toBe(false);
        expect(leerArchivoCursor(cur(dib32(32), 32, 0, 0).slice(0, 60), "x.cur").ok).toBe(false);
        const grande = codificarPng(300, 1, new Uint8Array(1200));
        expect(leerArchivoCursor(grande, "x.png").ok).toBe(false);
    });
});

describe("paquete starseed.cursor", () => {
    it("ida y vuelta de un cursor: mismo dibujo y punta, id nuevo", () => {
        const l = importarArchivo(cur(dib32(32), 32, 4, 6), "mio.cur");
        expect(l.ok && l.tipo).toBe("cursor");
        if (!l.ok || l.tipo !== "cursor") return;
        const texto = paqueteATexto(paqueteDeCursor({ ...l.cursor, autor: "Maggasukha", licencia: "CC-BY-4.0" }));
        const vuelta = importarArchivo(enc(texto), "mio.starseed-cursor.json", "libreria");
        expect(vuelta.ok && vuelta.tipo).toBe("cursor");
        if (!vuelta.ok || vuelta.tipo !== "cursor") return;
        expect(vuelta.cursor).toMatchObject({ imagen: l.cursor.imagen, hx: 4, hy: 6, autor: "Maggasukha", licencia: "CC-BY-4.0", origen: "libreria" });
        expect(vuelta.cursor.id).not.toBe(l.cursor.id);
    });
    it("preajuste del cursor StarSeed: solo claves conocidas y en rango", () => {
        const p = paqueteDePreset("Ámbar", { ajustes: { tamano: 40, aura: "#ffbf00", mirada: false }, click: "star-burst" });
        const l = leerPaquete(JSON.stringify({ ...p, ajustes: { ...p.ajustes, tamano: 999, malicioso: "<x>" } }));
        expect(l.ok && l.tipo).toBe("preset");
        if (!l.ok || l.tipo !== "preset") return;
        expect(l.preset).toEqual({ ajustes: { aura: "#ffbf00", mirada: false }, click: "star-burst" });
    });
    it("rechaza imágenes disfrazadas y otros formatos", () => {
        const html = `data:image/png;base64,${Buffer.from("<html>").toString("base64")}`;
        expect(leerPaquete({ formato: "starseed.cursor", version: 1, nombre: "x", cursor: { imagen: html, ancho: 8, alto: 8, hx: 0, hy: 0, formato: "png" } }).ok).toBe(false);
        expect(leerPaquete({ formato: "starseed.cursor", version: 1, nombre: "x", cursor: { imagen: "javascript:alert(1)", ancho: 8, alto: 8, hx: 0, hy: 0, formato: "png" } }).ok).toBe(false);
        expect(leerPaquete({ formato: "starseed.iconos", version: 1 }).ok).toBe(false);
        expect(leerPaquete({ formato: "starseed.cursor", version: 2, nombre: "x" }).ok).toBe(false);
    });
});

describe("almacén de cursores propios", () => {
    beforeEach(() => localStorage.clear());

    it("guarda, lista, pinta con la punta y borra", () => {
        const l = importarArchivo(enc(SVG_FLECHA), "flecha.svg");
        if (!l.ok || l.tipo !== "cursor") throw new Error("no leyó");
        const c = { ...l.cursor, hx: 2, hy: 2 };
        expect(guardarCursorPropio(c)).toEqual({ ok: true, id: c.id });
        expect(listarCursoresPropios().map((x) => x.id)).toEqual([c.id]);
        expect(cssDePropio(listarCursoresPropios()[0])).toMatch(/^url\("data:image\/svg\+xml;charset=utf-8,%3Csvg%20width%3D%2232%22%20height%3D%2232%22.*"\) 2 2, auto$/);
        expect(idDePropio(opcionDePropio(c.id))).toBe(c.id);
        expect(borrarCursorPropio(c.id).ok).toBe(true);
        expect(listarCursoresPropios()).toEqual([]);
    });
    it("descarta al leer lo que alguien metió a mano en el almacén", () => {
        const bueno = validarPropio({ id: "a1", nombre: "ok", formato: "svg", svg: SVG_FLECHA, ancho: 32, alto: 32, hx: 0, hy: 0, origen: "archivo", creado: "" });
        expect(bueno).not.toBeNull();
        localStorage.setItem(CLAVE_CURSORES_PROPIOS, JSON.stringify([bueno, { ...bueno, id: "b2", svg: "<svg><script/></svg>" }, { ...bueno, id: "../x" }]));
        expect(listarCursoresPropios().map((x) => x.id)).toEqual(["a1"]);
        expect(leerListaPropios("no es json")).toEqual([]);
    });
    it("no deja pasar de tope ni imágenes que el navegador no aceptaría", () => {
        const l = importarArchivo(enc(SVG_FLECHA), "f.svg");
        if (!l.ok || l.tipo !== "cursor") throw new Error("no leyó");
        for (let i = 0; i < MAX_PROPIOS; i++) expect(guardarCursorPropio({ ...l.cursor, id: `c${i}` }).ok).toBe(true);
        expect(guardarCursorPropio({ ...l.cursor, id: "otro" }).ok).toBe(false);
        localStorage.clear();
        const png = codificarPng(200, 2, new Uint8Array(1600));
        const g = importarArchivo(png, "g.png");
        if (!g.ok || g.tipo !== "cursor") throw new Error("no leyó");
        const r = guardarCursorPropio(g.cursor);
        expect(r.ok).toBe(false);
        expect(!r.ok && r.motivo).toMatch(/128/);
    });
    it("idDePropio rechaza ids raros", () => {
        expect(idDePropio("propio-")).toBeNull();
        expect(idDePropio("propio-a b")).toBeNull();
        expect(idDePropio("mausbot-x")).toBeNull();
    });
});

describe("Astraura: encargo y lectura de un cursor", () => {
    it("el encargo pide JSON con svg y punta, y lleva la descripción y el color", async () => {
        const { construirEncargoCursor } = await import("../ia");
        const m = construirEncargoCursor({ descripcion: "  flecha   de cristal ", color: "#ffbf00" });
        expect(m[0].content).toMatch(/"punta"/);
        expect(m[1].content).toContain("flecha de cristal");
        expect(m[1].content).toContain("#ffbf00");
    });
    it("lee JSON (con texto alrededor), sanea el dibujo y acota la punta", async () => {
        const { leerRespuestaCursor } = await import("../ia");
        const r = leerRespuestaCursor(`Aquí va:\n${JSON.stringify({ nombre: "Semilla", punta: [40, -3], svg: SVG_FLECHA.replace("<path", "<script>x</script><path") })}`);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.cursor).toMatchObject({ nombre: "Semilla", hx: 31, hy: 0, origen: "astraura", formato: "svg" });
        expect(r.cursor.svg).not.toMatch(/script/);
        expect(validarPropio(r.cursor)).not.toBeNull();
    });
    it("acepta un <svg> suelto y rechaza respuestas sin dibujo", async () => {
        const { leerRespuestaCursor } = await import("../ia");
        expect(leerRespuestaCursor(`mira ${SVG_FLECHA} listo`).ok).toBe(true);
        expect(leerRespuestaCursor("no sé dibujar").ok).toBe(false);
        expect(leerRespuestaCursor("").ok).toBe(false);
    });
});

describe("Protomolécula: átomo «Cursor StarSeed»", () => {
    it("ida y vuelta: los ajustes de la cuenta salen como molécula y vuelven acotados", async () => {
        const { AJUSTES_CURSOR_FABRICA } = await import("@/lib/desktop/cursor-ajustes");
        const { CURSOR_STARSEED, ajustesDesdeMolecula, moleculaDesdeCursor } = await import("@/lib/protomolecula/atomos/cursor-starseed");
        const { claveDe } = await import("@/lib/protomolecula/parametros");
        const m = moleculaDesdeCursor({ ...AJUSTES_CURSOR_FABRICA, tamano: 40, aura: "#ff2bd6", mirada: false }, 1000);
        expect(m.atomos[0].herramientaId).toBe(CURSOR_STARSEED.herramientaId);
        const atomoId = m.atomos[0].id;
        expect(ajustesDesdeMolecula(m)).toMatchObject({ tamano: 40, aura: "#ff2bd6", mirada: false, estados: true });
        m.valores[claveDe({ atomoId, parametroId: "tamano" })] = 500;
        m.valores[claveDe({ atomoId, parametroId: "aura" })] = "javascript:x";
        const vuelta = ajustesDesdeMolecula(m)!;
        expect(vuelta.tamano).toBe(64);
        expect(vuelta.aura).toBeUndefined();
        expect(ajustesDesdeMolecula({ ...m, atomos: [] })).toBeNull();
    });
    it("está registrado con su vista", async () => {
        const { ATOMOS_PROPIOS, VISTAS_COMPONENTE } = await import("@/lib/protomolecula/atomos");
        expect(ATOMOS_PROPIOS.some((a) => a.herramientaId === "cursor-starseed")).toBe(true);
        expect(typeof VISTAS_COMPONENTE["cursor-starseed"]).toBe("function");
    });
});
