/**
 * PSP0101C · contestar por orden cuando la cámara tarda o quien llamaba ya colgó.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VENTANA_ESPERA_MS, VigiaMano, type FotoLlamadas } from "../a-mano";

const foto = (o: Partial<FotoLlamadas>): FotoLlamadas => ({ activa: null, fase: null, motivoFin: null, timbres: [], rechazos: 0, ...o });

describe("PSP0101C · el vigía no toma por una persona una orden lenta", () => {
    it("la cámara tarda 70 s: sigue siendo del guion", () => {
        const v = new VigiaMano();
        v.observar(foto({ timbres: ["a"] }), 0);
        const fin = v.empezar("contestar", 0);
        fin(70_000);
        expect(v.observar(foto({ activa: "a", fase: "en-curso" }), 70_400)).toBeNull();
    });
    it("si la orden terminó sin contestar, lo que haga después una persona se ve", () => {
        const v = new VigiaMano();
        v.observar(foto({ timbres: ["a"] }), 0);
        v.empezar("contestar", 0)(1_000);
        expect(v.observar(foto({ activa: "a", fase: "en-curso" }), 1_000 + VENTANA_ESPERA_MS + 1)).toBe("contesto");
    });
    it("sin orden, es una persona", () => {
        const v = new VigiaMano();
        v.observar(foto({ timbres: ["a"] }), 0);
        expect(v.observar(foto({ activa: "a", fase: "en-curso", timbres: [] }), 500)).toBe("contesto");
    });
});

const h = vi.hoisted(() => ({
    estado: { activa: null as { sesionId: string } | null, timbres: [] as unknown[] },
    aceptar: vi.fn(),
}));
vi.mock("@/lib/llamadas/store", () => ({ leerLlamadas: () => h.estado }));
vi.mock("@/lib/llamadas/acciones", () => ({ aceptarTimbre: h.aceptar, colgarLlamada: vi.fn() }));
vi.mock("@/lib/llamadas/voz-datos/diagnostico", () => ({ anotarLlamada: vi.fn() }));

import { ejecutarEnApp } from "@/lib/control-remoto/ejecutores";
import { cerrarMediosSinteticos, tocanMediosSinteticos } from "@/lib/llamadas/medios-banco";

describe("PSP0101C · «contestar» con la marca del banco", () => {
    const ctx = { cuentaPropia: "u1" } as Parameters<typeof ejecutarEnApp>[2];
    const banco = { esc: "malla", serie: "dentro", n: 1 };
    beforeEach(() => {
        h.estado.activa = null;
        h.estado.timbres = [{ sesionId: "s1", llegada: 1, llamante: { uid: "u1" } }];
        h.aceptar.mockReset();
    });
    afterEach(() => cerrarMediosSinteticos());

    it("usa medios de prueba mientras contesta, y solo entonces", async () => {
        let durante = false;
        h.aceptar.mockImplementation(async () => {
            durante = tocanMediosSinteticos(true);
            h.estado.activa = { sesionId: "s1" };
        });
        await expect(ejecutarEnApp("contestar", { camara: true, banco }, ctx)).resolves.toEqual({ contestada: "s1" });
        expect(durante).toBe(true);
        expect(tocanMediosSinteticos(true)).toBe(false);
    });
    it("sin la marca no hay medios de prueba", async () => {
        let durante = true;
        h.aceptar.mockImplementation(async () => {
            durante = tocanMediosSinteticos(true);
            h.estado.activa = { sesionId: "s1" };
        });
        await ejecutarEnApp("contestar", { camara: true }, ctx);
        expect(durante).toBe(false);
    });
    it("si no se llegó a entrar en la llamada, no dice que contestó", async () => {
        h.aceptar.mockResolvedValue(undefined);
        await expect(ejecutarEnApp("contestar", { camara: true, banco }, ctx)).rejects.toThrow("no-contestada");
    });
});
