// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { getApp } from "@/components/dashboard/apps/app-catalog";
import { getWidgetCatalog } from "@/components/desktop/desktop-widget-host";
import { cambiarDiseno, cambiarTiempos, leerSalva, usarDisenoPropio } from "../almacen";
import { CLAVE_SALVA, DISENO_FABRICA, enPalabras, enlaceSeguro, idYouTube, LISTOS, mezclarDiseno, resolverSalva, sanearAlmacen, sanearDiseno, TIEMPOS_FABRICA } from "../config";
import { crearEscena } from "../escenas";
import { ESCENAS } from "../config";
import { horaEnPalabras, partirHora } from "../hora";
import { avisoTiempos, decidirFase, mantenerDespierta, RELEVO_MIN } from "../inactividad";

const MIN = 60_000;
const base = { ocupada: false, aMano: false };

describe("salvapantallas · lo que viene de fábrica", () => {
    it("no cambia nada a nadie: apagado, y el aparato decide cuándo descansa", () => {
        const { tiempos, diseno } = resolverSalva(sanearAlmacen(null), "n1");
        expect(tiempos).toEqual(TIEMPOS_FABRICA);
        expect(decidirFase({ ...base, tiempos, quieta: 999 * MIN })).toBe("normal");
        expect(mantenerDespierta({ ...base, tiempos, quieta: 0 })).toBe(false);
        expect(diseno).toMatchObject({ tipo: "fondo", ambiente: { oscurecer: 0, desenfoque: 0 }, reloj: { visible: true }, interactivo: false });
    });
    it("los widgets de fábrica existen y las combinaciones listas son válidas", () => {
        const hay = new Set<string>(getWidgetCatalog().map((w) => w.type));
        expect(DISENO_FABRICA.widgets.tipos.filter((t) => !hay.has(t))).toEqual([]);
        for (const l of LISTOS) expect(mezclarDiseno(DISENO_FABRICA, l.parche).tipo).toBe(l.parche.tipo);
        expect(getApp("no-existe")).toBeUndefined();
    });
});

describe("salvapantallas · cuándo salta y cuándo se apaga", () => {
    const tiempos = { ...TIEMPOS_FABRICA, salvapantallas: true, esperaMin: 5, apagarMin: 15 };
    it("salta, después se apaga, y solo entonces suelta la pantalla", () => {
        expect(decidirFase({ ...base, tiempos, quieta: 5 * MIN - 1 })).toBe("normal");
        expect(decidirFase({ ...base, tiempos, quieta: 5 * MIN })).toBe("salvapantallas");
        expect(mantenerDespierta({ ...base, tiempos, quieta: 15 * MIN - 1 })).toBe(true);
        expect(decidirFase({ ...base, tiempos, quieta: 15 * MIN })).toBe("apagada");
        expect(mantenerDespierta({ ...base, tiempos, quieta: 15 * MIN })).toBe(false);
    });
    it("con el bloqueo apagado nunca se apaga y la pantalla sigue encendida", () => {
        const t = { ...tiempos, bloqueo: false };
        expect(decidirFase({ ...base, tiempos: t, quieta: 999 * MIN })).toBe("salvapantallas");
        expect(mantenerDespierta({ ...base, tiempos: t, quieta: 999 * MIN })).toBe(true);
    });
    it("no salta encima de un video o una llamada, pero sí si se pide a mano", () => {
        expect(decidirFase({ tiempos, quieta: 60 * MIN, ocupada: true, aMano: false })).toBe("normal");
        expect(decidirFase({ tiempos: TIEMPOS_FABRICA, quieta: 0, ocupada: true, aMano: true })).toBe("salvapantallas");
    });
    it("si decide el aparato, el salvapantallas se ve un rato y luego lo deja descansar", () => {
        const t = { ...tiempos, apagarMin: 0 };
        expect(mantenerDespierta({ ...base, tiempos: t, quieta: (5 + RELEVO_MIN) * MIN - 1 })).toBe(true);
        expect(mantenerDespierta({ ...base, tiempos: t, quieta: (5 + RELEVO_MIN) * MIN })).toBe(false);
    });
    it("avisa si la pantalla se apagaría antes de verlo", () => {
        expect(avisoTiempos({ ...tiempos, apagarMin: 5 })).toMatch(/antes/);
        expect(avisoTiempos(tiempos)).toBeNull();
    });
});

describe("salvapantallas · saneado", () => {
    it("tira lo que no reconoce y recorta los números", () => {
        const d = sanearDiseno({
            tipo: "virus", reloj: { tamano: 99, color: "url(x)", mensaje: "x".repeat(500) }, ambiente: { oscurecer: 5 },
            app: { id: "../../etc", enlace: "javascript:alert(1)" }, video: { medio: { clase: "enlace", valor: "http://inseguro.test/a.mp4" } },
            widgets: { tipos: ["CLOCK", "CLOCK", "<b>", 3] }, animacion: { colores: ["rojo", "#ABCDEF"] },
        });
        expect(d).toMatchObject({ tipo: "fondo", reloj: { tamano: 2, color: "#ffffff" }, ambiente: { oscurecer: 0.8 }, app: { id: null, enlace: "" }, video: { medio: null }, widgets: { tipos: ["CLOCK"] }, animacion: { colores: ["#abcdef"] } });
        expect(d.reloj.mensaje).toHaveLength(120);
        expect(sanearAlmacen("{roto")).toEqual({ v: 1, diseno: DISENO_FABRICA, neuronas: {} });
        expect(resolverSalva(sanearAlmacen(null), "constructor").tiempos).toEqual(TIEMPOS_FABRICA);
    });
    it("los enlaces son https, y YouTube se reconoce en sus formas", () => {
        expect(enlaceSeguro("ejemplo.org/a")).toBe("https://ejemplo.org/a");
        for (const malo of ["http://a.org", "data:text/html,x", "https://u:p@a.org", "https://local", ""]) expect(enlaceSeguro(malo)).toBeNull();
        for (const u of ["https://youtu.be/abcDEF12345", "https://www.youtube.com/watch?v=abcDEF12345&t=3", "https://m.youtube.com/shorts/abcDEF12345"]) expect(idYouTube(u)).toBe("abcDEF12345");
        expect(idYouTube("https://noyoutube.com/watch?v=abcDEF12345")).toBeNull();
    });
});

describe("salvapantallas · almacén", () => {
    it("el diseño es de la cuenta, los tiempos del aparato, y el diseño propio no toca el común", () => {
        localStorage.removeItem(CLAVE_SALVA);
        cambiarTiempos({ esperaMin: 2 });
        cambiarDiseno({ tipo: "animacion" });
        const guardado = () => sanearAlmacen(localStorage.getItem(CLAVE_SALVA));
        expect(guardado().diseno.tipo).toBe("animacion");
        expect(resolverSalva(guardado(), "otra")).toMatchObject({ tiempos: TIEMPOS_FABRICA, diseno: { tipo: "animacion" } });
        usarDisenoPropio(true);
        cambiarDiseno({ reloj: { segundos: true } });
        expect(leerSalva()).toMatchObject({ propio: true, tiempos: { esperaMin: 2 }, diseno: { reloj: { segundos: true, estilo: "digital" } } });
        expect(guardado().diseno.reloj.segundos).toBe(false);
        usarDisenoPropio(false);
        expect(leerSalva()).toMatchObject({ propio: false, diseno: { reloj: { segundos: false } } });
    });
});

describe("salvapantallas · hora y escenas", () => {
    const a = (h: number, m: number) => new Date(2026, 0, 1, h, m);
    it("dice la hora como se habla", () => {
        expect(horaEnPalabras(a(13, 0))).toBe("Es la una en punto");
        expect(horaEnPalabras(a(10, 15))).toBe("Son las diez y cuarto");
        expect(horaEnPalabras(a(12, 45))).toBe("Es la una menos cuarto");
        expect(horaEnPalabras(a(23, 58))).toBe("Son las doce en punto");
        expect(partirHora(a(0, 5), true)).toMatchObject({ h: "12", m: "05", sufijo: "a. m." });
        expect(enPalabras(90)).toBe("1 h 30 min");
    });
    it("cada escena pinta sin fallar, también muy pequeña", () => {
        const ctx = new Proxy({}, { get: (_o, k) => (String(k).startsWith("create") ? () => ({ addColorStop: vi.fn() }) : () => undefined), set: () => true }) as unknown as CanvasRenderingContext2D;
        for (const { id } of ESCENAS) for (const [w, h] of [[800, 450], [0, 0]]) {
            const pintar = crearEscena(id, w, h, { colores: ["#00f0ff"], cantidad: 2 });
            for (let i = 0; i < 5; i++) pintar(ctx, i, 0.1, { x: 5, y: 5, fuerza: 1 });
        }
    });
});
