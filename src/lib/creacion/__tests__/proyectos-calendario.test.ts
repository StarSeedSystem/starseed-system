import { describe, it, expect } from "vitest";
import {
  AVISOS_POR_DEFECTO,
  datosWidgetProyecto,
  diferenciarCalendario,
  eventoDeProyecto,
  fechaDia,
  planearCalendarioProyecto,
  refHito,
  type ProyectoParaCalendario,
} from "../proyectos-calendario";

const base: ProyectoParaCalendario = {
  id: "p1",
  nombre: "Huerta",
  visibilidad: "publica",
  archivado: false,
  hitos: [
    { id: "h1", titulo: "Siembra", fecha: "2027-03-10", completado: false },
    { id: "h2", titulo: "Riego", fecha: "2027-02-01", completado: true },
    { id: "h3", titulo: "Cosecha", fecha: "2027-06-30", completado: false },
    { id: "h4", titulo: "Rota", fecha: "no-fecha", completado: false },
  ],
};

describe("planearCalendarioProyecto", () => {
  it("agenda solo hitos pendientes con fecha válida y avisos de 1 día y 1 hora", () => {
    const plan = planearCalendarioProyecto(base);
    expect(plan.map((e) => e.sourceRef)).toEqual([refHito("p1", "h1"), refHito("p1", "h3")]);
    expect(plan[0].avisos.map((a) => a.leadMinutes)).toEqual([1440, 60]);
    expect(plan[0].item.visibility).toBe("publico");
  });
  it("archivado o con calendario apagado no agenda nada", () => {
    expect(planearCalendarioProyecto({ ...base, archivado: true })).toEqual([]);
    expect(planearCalendarioProyecto({ ...base, ajustes: { notificaciones: true, calendario: false } })).toEqual([]);
  });
  it("respeta avisos editados y no comparte referencias con los por defecto", () => {
    const plan = planearCalendarioProyecto(base, [{ leadMinutes: 15, type: "alarma", label: "15 min" }]);
    expect(plan[0].avisos).toHaveLength(1);
    const porDefecto = planearCalendarioProyecto(base);
    porDefecto[0].avisos[0].leadMinutes = 1;
    expect(AVISOS_POR_DEFECTO[0].leadMinutes).toBe(1440);
  });
});

describe("diferenciarCalendario", () => {
  it("separa nuevas, cambiadas y por quitar", () => {
    const antes = planearCalendarioProyecto(base);
    const despues = planearCalendarioProyecto({
      ...base,
      hitos: [
        { id: "h1", titulo: "Siembra", fecha: "2027-03-20", completado: false },
        { id: "h5", titulo: "Poda", fecha: "2027-08-01", completado: false },
      ],
    });
    const c = diferenciarCalendario(antes, despues);
    expect(c.actualizar.map((e) => e.sourceRef)).toEqual([refHito("p1", "h1")]);
    expect(c.agendar.map((e) => e.sourceRef)).toEqual([refHito("p1", "h5")]);
    expect(c.quitar).toEqual([refHito("p1", "h3")]);
  });
  it("al archivar quita todo", () => {
    const antes = planearCalendarioProyecto(base);
    const c = diferenciarCalendario(antes, planearCalendarioProyecto({ ...base, archivado: true }));
    expect(c.quitar).toHaveLength(2);
    expect(c.agendar).toEqual([]);
  });
});

describe("datosWidgetProyecto", () => {
  it("da el próximo hito desde hoy y el avance", () => {
    const d = datosWidgetProyecto(base, "2027-03-11");
    expect(d.proximoHito).toEqual({ id: "h3", titulo: "Cosecha", fecha: "2027-06-30" });
    expect(d.avance).toBe(25);
    expect(d.hitosPendientes).toBe(3);
  });
  it("sin hitos: avance 0 y sin próximo", () => {
    expect(datosWidgetProyecto({ ...base, hitos: [] }, "2027-01-01")).toMatchObject({ proximoHito: null, avance: 0 });
  });
});

describe("eventoDeProyecto y fechaDia", () => {
  it("crea el evento del OS con clave estable", () => {
    const e = eventoDeProyecto(base, { id: "e1", titulo: "Reunión", fecha: "2027-04-02", hora: "18:30" });
    expect(e?.sourceRef).toBe("proyecto:p1:evento:e1");
    expect(e?.item).toMatchObject({ date: "2027-04-02", time: "18:30" });
  });
  it("rechaza fechas imposibles", () => {
    expect(fechaDia("2027-02-30")).toBeNull();
    expect(eventoDeProyecto(base, { id: "e", titulo: "x", fecha: "ayer" })).toBeNull();
  });
});
