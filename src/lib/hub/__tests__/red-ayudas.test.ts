import { describe, expect, it } from "vitest";
import { aportacionesVacias, guardarSolicitud } from "../aportaciones";
import { confirmadasPara, mezclarSolicitudes, type RedHub, type SolicitudRed } from "../red-ayudas";

const deRed = (id: string, x: Partial<SolicitudRed> = {}): SolicitudRed => ({
    id, firma: "Ana", datos: { title: "Huerto", description: "Regar", urgency: "Alto", date: "2027-01-02", tags: ["eco", 3] },
    abierta: true, mia: false, personas: 0, miAyuda: null, ayudas: [], ...x,
});
const red = (...solicitudes: SolicitudRed[]): RedHub => ({ solicitudes, semillasPorAyuda: 300, entregadas: 0, porEntregar: 0 });

describe("peticiones del Hub entre personas", () => {
    it("enseña las de otros con la forma de la página y las marca como ajenas", () => {
        const [v] = mezclarSolicitudes(aportacionesVacias("yo"), red(deRed("rec-1")));
        expect(v).toMatchObject({ id: "rec-1", mia: false, datos: { title: "Huerto", urgencyVal: 3, tags: ["eco"], members: [], ajena: true } });
    });

    it("sin red cada persona sigue viendo lo suyo, y una copia ajena no pasa por propia", () => {
        let a = guardarSolicitud(aportacionesVacias("yo"), "rec-mia", { title: "Mía" });
        a = guardarSolicitud(a, "rec-otra", { title: "De otra", ajena: true });
        expect(mezclarSolicitudes(a, null).map((v) => [v.id, v.mia])).toEqual([["rec-mia", true], ["rec-otra", false]]);
    });

    it("no repite, usa el texto de la red y conserva lo que la persona guardó", () => {
        const a = guardarSolicitud(aportacionesVacias("yo"), "rec-1", { title: "Viejo", ajena: true, members: [{ name: "Yo" }], calendarItemId: "c1" });
        const v = mezclarSolicitudes(a, red(deRed("rec-1")));
        expect(v).toHaveLength(1);
        expect(v[0].datos).toMatchObject({ title: "Huerto", members: [{ name: "Yo" }], calendarItemId: "c1" });
    });

    it("solo cuentan las ayudas confirmadas", () => {
        const r = red(deRed("rec-1", { miAyuda: "terminada" }), deRed("rec-2", { miAyuda: "confirmada" }));
        expect([...confirmadasPara(r)]).toEqual(["rec-2"]);
        expect(confirmadasPara(null).size).toBe(0);
    });
});
