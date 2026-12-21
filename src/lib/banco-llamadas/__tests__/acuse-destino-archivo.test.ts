/**
 * LAB1220B · la orden prueba-archivo usa la huella que DEVUELVE el destino, nunca una copia de la de origen.
 * Puro: `resultadoArchivoDesdeAcuse` (lo que `app.ts` hace con el acuse) y `ejecutarOrdenMalla` / `lineaFinMalla`.
 */
import { describe, it, expect } from "vitest";
import { ejecutarOrdenMalla, leerOrdenMalla, lineaFinMalla, resultadoArchivoDesdeAcuse, HUELLA_SIN_MEDIR, type MundoMalla } from "../ordenes-malla";

const DESTINO = "b".repeat(64);
const H_ORIGEN = "1".repeat(64);
const H_OTRA = "2".repeat(64);

function orden() {
    return leerOrdenMalla({ v: 1, tipo: "prueba-archivo", id: "a-001", origen: "test", destino: DESTINO, caduca_ms: Date.now() + 60_000, bytes: 1_000_000 })!;
}

function mundoCon(archivo: Awaited<ReturnType<MundoMalla["enviarArchivo"]>>): MundoMalla {
    return {
        carrilDisponible: () => true,
        enviarMensaje: async () => ({ ok: true, acuse: true, via: "auto", ms: 1 }),
        enviarArchivo: async () => archivo,
        hacerLlamada: async () => ({ ok: true, medio: "webrtc", audio: true, video: true, reanudacionMs: 0 }),
    };
}

const acuse = (x: Partial<{ huella: string | null; bytes: number | null; msTrozos: number | null; via: string | null; relevo: boolean | null }> = {}) => ({
    huella: null,
    bytes: null,
    msTrozos: null,
    via: null,
    relevo: null,
    ...x,
});

describe("resultadoArchivoDesdeAcuse", () => {
    it("usa la huella del destino, sus ms y su vía; kbps con los bytes y ms medidos allí", () => {
        const r = resultadoArchivoDesdeAcuse({
            enviado: true,
            huellaOrigen: H_ORIGEN,
            via: "auto",
            fase: "completada",
            acuse: acuse({ huella: H_ORIGEN, bytes: 1_000_000, msTrozos: 800, via: "misma-red-local", relevo: false }),
        });
        expect(r).toMatchObject({ ok: true, huellaOrigen: H_ORIGEN, huellaDestino: H_ORIGEN, msDestino: 800, viaDestino: "misma-red-local", relevoDestino: false, kbps: 10_000 });
    });

    it("la huella del destino es distinta → se devuelve tal cual (no se iguala a la de origen)", () => {
        const r = resultadoArchivoDesdeAcuse({ enviado: true, huellaOrigen: H_ORIGEN, via: "auto", fase: "completada", acuse: acuse({ huella: H_OTRA, bytes: 10, msTrozos: 5 }) });
        expect(r.huellaDestino).toBe(H_OTRA);
    });

    it("acuse sin huella (receptor viejo) → NO ok, motivo sin-huella-destino, huella de destino sin medir", () => {
        const r = resultadoArchivoDesdeAcuse({ enviado: true, huellaOrigen: H_ORIGEN, via: "auto", fase: "completada", acuse: acuse() });
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("sin-huella-destino");
        expect(r.huellaDestino).toBe(HUELLA_SIN_MEDIR);
        expect(r.huellaDestino).not.toBe(H_ORIGEN);
    });

    it("el archivo no terminó (error o tope) → NO ok con ese motivo, nada medido en destino", () => {
        const r = resultadoArchivoDesdeAcuse({ enviado: true, huellaOrigen: H_ORIGEN, via: "auto", fase: "tiempo-agotado", acuse: acuse() });
        expect(r).toMatchObject({ ok: false, motivo: "sin-acuse-tiempo-agotado", huellaDestino: HUELLA_SIN_MEDIR });
        const e = resultadoArchivoDesdeAcuse({ enviado: true, huellaOrigen: H_ORIGEN, via: "auto", fase: "error", motivo: "hash-no-coincide", acuse: acuse() });
        expect(e).toMatchObject({ ok: false, motivo: "hash-no-coincide" });
    });

    it("no salió → NO ok con el motivo del envío", () => {
        const r = resultadoArchivoDesdeAcuse({ enviado: false, motivo: "sin enlace", huellaOrigen: H_ORIGEN, via: "auto", fase: "no-salio", acuse: acuse() });
        expect(r).toMatchObject({ ok: false, motivo: "sin enlace" });
    });
});

describe("ejecutarOrdenMalla · prueba-archivo con la huella del destino", () => {
    it("huella de destino igual a la de origen → ok y la línea lleva huella-destino real, ms-destino y via-destino", async () => {
        const o = orden();
        const r = await ejecutarOrdenMalla(
            o,
            mundoCon({ ok: true, huellaOrigen: H_ORIGEN, huellaDestino: H_ORIGEN, via: "auto", kbps: 10_000, msDestino: 800, viaDestino: "misma-red-local", relevoDestino: false, relevo: "9a543488-0000-4000-8000-000000000000" }),
        );
        expect(r.ok).toBe(true);
        const linea = lineaFinMalla(o, r);
        expect(linea).toContain(`huella-destino=${H_ORIGEN}`);
        expect(linea).toContain("ms-destino=800");
        expect(linea).toContain("via=auto");
        expect(linea).toContain("via-destino=misma-red-local");
        // Integración A+B: «relevo-destino» es lo que dice el destino (sí/no); «relevo=<8>» la neurona relevo según el origen.
        expect(linea).toContain("relevo-destino=no");
        expect(linea).toContain("relevo=9a543488");
    });

    it("un trozo corrompido (huella distinta en destino) → huella-distinta", async () => {
        const r = await ejecutarOrdenMalla(orden(), mundoCon({ ok: true, huellaOrigen: H_ORIGEN, huellaDestino: H_OTRA, via: "auto", kbps: 1 }));
        expect(r).toMatchObject({ ok: false, motivo: "huella-distinta" });
    });

    it("«sin medir» nunca cuenta como igual, ni siquiera si el origen también está sin medir", async () => {
        const a = await ejecutarOrdenMalla(orden(), mundoCon({ ok: true, huellaOrigen: H_ORIGEN, huellaDestino: HUELLA_SIN_MEDIR, via: "auto", kbps: 1 }));
        expect(a).toMatchObject({ ok: false, motivo: "sin-huella-destino" });
        const b = await ejecutarOrdenMalla(orden(), mundoCon({ ok: true, huellaOrigen: HUELLA_SIN_MEDIR, huellaDestino: HUELLA_SIN_MEDIR, via: "auto", kbps: 1 }));
        expect(b.ok).toBe(false);
        const c = await ejecutarOrdenMalla(orden(), mundoCon({ ok: true, huellaOrigen: "", huellaDestino: "", via: "auto", kbps: 1 }));
        expect(c.ok).toBe(false);
        const linea = lineaFinMalla(orden(), a);
        expect(linea).toContain(`huella-destino=${HUELLA_SIN_MEDIR}`);
        expect(linea).toContain("ms-destino=sin-medir");
    });
});
