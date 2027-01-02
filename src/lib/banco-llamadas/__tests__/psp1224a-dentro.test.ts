/** PSP1224A · órdenes nuevas: lectura, descarga y VPN; `desde`; y lo que escriben en la línea final. */
import { describe, expect, it } from "vitest";
import { ejecutarOrdenMalla, leerOrdenMalla, lineaFinMalla, topeOrdenMs, type MundoMalla } from "../ordenes-malla";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const base = (x: Record<string, unknown>) => ({ v: 1, id: "p-1", origen: "direccion", destino: A, caduca_ms: 10_000, ...x });
const mundo = (x: Partial<MundoMalla>): MundoMalla => ({ ahora: () => 0, ...x }) as MundoMalla;

describe("PSP1224A · forma de las órdenes", () => {
    it("lectura: que obligatorio y de la lista", () => {
        expect(leerOrdenMalla(base({ tipo: "prueba-lectura", que: "vpn" }))).toMatchObject({ que: "vpn", destino: A });
        expect(leerOrdenMalla(base({ tipo: "prueba-lectura" }))).toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-lectura", que: "claves" }))).toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-lectura", que: "vpn", otra: 1 }))).toBeNull();
    });
    it("descarga y VPN las ejecuta el propio destino", () => {
        expect(leerOrdenMalla(base({ tipo: "prueba-descarga" }))).toMatchObject({ desde: A });
        expect(leerOrdenMalla(base({ tipo: "prueba-vpn", desde: B }))).toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-vpn", duracion_ms: 500_000 }))).toBeNull();
    });
    it("desde: en las de siempre, otra neurona distinta del destino y del grupo", () => {
        expect(leerOrdenMalla(base({ tipo: "prueba-mensaje", desde: B }))).toMatchObject({ desde: B });
        expect(leerOrdenMalla(base({ tipo: "prueba-mensaje", desde: A }))).toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-llamada", desde: B, grupo: [B] }))).toBeNull();
        expect(leerOrdenMalla({ ...base({ tipo: "prueba-internet", desde: B }), puerta: A })).toMatchObject({ desde: B });
    });
});

describe("PSP1224A · ejecución y línea", () => {
    const correr = async (x: Record<string, unknown>, m: Partial<MundoMalla>) => {
        const o = leerOrdenMalla(base(x))!;
        const r = await ejecutarOrdenMalla(o, mundo(m));
        return { r, linea: lineaFinMalla(o, r) };
    };
    it("lectura: los estados, con lo que no se sabe dicho", async () => {
        const { r, linea } = await correr({ tipo: "prueba-lectura", que: "permisos" }, { leerNeurona: async () => ({ ok: true, datos: { sistema: "android", estados: { vpn: "concedido", camara: null } } }) });
        expect(r.ok).toBe(true);
        expect(linea).toContain("que=permisos sistema=android estados=vpn:concedido,camara:sin-dato");
    });
    it("lectura fallida: el motivo de la otra neurona", async () => {
        const { linea } = await correr({ tipo: "prueba-lectura", que: "vpn" }, { leerNeurona: async () => ({ ok: false, motivo: "no-autorizado" }) });
        expect(linea).toContain("resultado=fallo motivo=no-autorizado");
    });
    it("sin soporte y de otra cuenta, no", async () => {
        expect((await correr({ tipo: "prueba-vpn" }, {})).r.motivo).toBe("vpn-sin-soporte");
        expect((await correr({ tipo: "prueba-vpn" }, { esDeMiCuenta: async () => false })).r.motivo).toBe("otra-cuenta");
    });
    it("llamada: audio e imagen sin medir se dicen «sin-medir», nunca «si»", async () => {
        const { linea } = await correr({ tipo: "prueba-llamada", desde: B }, {
            hacerLlamada: async () => ({ ok: true, medio: "enlace-datos", audio: null, video: true, reanudacionMs: 0, recepcion: { aqui: { audio: true, video: true }, alli: { audio: null, video: true } } }),
        });
        expect(linea).toContain(`desde=${B.slice(0, 8)}`);
        expect(linea).toContain("audio=sin-medir video=si aqui=si,si alli=sin-medir,si");
    });
    it("llamada sin imagen: dice qué manda cada lado (PSP0102D); con imagen, nada", async () => {
        const llamada = (video: boolean) => correr({ tipo: "prueba-llamada", desde: B }, {
            hacerLlamada: async () => ({ ok: true, medio: "enlace-datos", audio: true, video, reanudacionMs: 0, recepcion: { aqui: { audio: true, video, envio: "ble:pausa-suelo" }, alli: { audio: true, video } } }),
        });
        expect((await llamada(false)).linea).toContain("envio=ble:pausa-suelo/sin-medir");
        expect((await llamada(true)).linea).not.toContain("envio=");
    });
    it("llamada contestada sin sonido medido: es un fallo, no un ok (PSP0102D)", async () => {
        const mudo = { audio: false, video: false };
        const r = await correr({ tipo: "prueba-llamada", desde: B }, {
            hacerLlamada: async () => ({ ok: true, medio: "enlace-datos", ...mudo, reanudacionMs: 0, recepcion: { aqui: mudo, alli: { audio: null, video: null } } }),
        });
        expect(r.linea).toContain("resultado=fallo motivo=sin-sonido");
    });
    it("cada orden tiene un tope", () => {
        for (const x of [{ tipo: "prueba-mensaje" }, { tipo: "prueba-archivo" }, { tipo: "prueba-llamada" }, { tipo: "prueba-descarga" }, { tipo: "prueba-vpn" }]) expect(topeOrdenMs(leerOrdenMalla(base(x))!)).toBeGreaterThan(30_000);
    });
});
