// DCK1220A · Deshacer/Rehacer del dock no hacían nada: el historial solo deshacía si la
// ÚLTIMA entrada era una acción reversible, y cada cambio de ruta se apunta encima.
import { describe, it, expect } from "vitest";
import { crearHistorialAcciones, type AccionEntrada } from "../historial-acciones";

function reversible(etiqueta: string, log: string[]): AccionEntrada {
  return {
    tipo: "accion",
    etiqueta,
    datos: { etiqueta },
    deshacer: () => log.push(`-${etiqueta}`),
    rehacer: () => log.push(`+${etiqueta}`),
  } as AccionEntrada;
}

describe("historial universal · deshacer y rehacer (DCK1220A)", () => {
  it("deshace la última acción reversible aunque después se haya navegado", () => {
    const h = crearHistorialAcciones({ tope: 50 });
    const log: string[] = [];
    h.registrar(reversible("Quitar del dock", log));
    h.registrar({ tipo: "ruta", etiqueta: "/hub", datos: { ruta: "/hub" } });
    expect(h.puedeDeshacer()).toBe(true);
    h.deshacer();
    expect(log).toEqual(["-Quitar del dock"]);
  });

  it("cada pulsación deshace UNA acción distinta (no la misma dos veces)", () => {
    const h = crearHistorialAcciones({ tope: 50 });
    const log: string[] = [];
    h.registrar(reversible("A", log));
    h.registrar(reversible("B", log));
    h.deshacer();
    h.deshacer();
    h.deshacer();
    expect(log).toEqual(["-B", "-A"]);
    expect(h.puedeDeshacer()).toBe(false);
  });

  it("rehacer sobrevive a un cambio de ruta y vuelve a dejarlo deshacible", () => {
    const h = crearHistorialAcciones({ tope: 50 });
    const log: string[] = [];
    h.registrar(reversible("A", log));
    h.deshacer();
    h.registrar({ tipo: "ruta", etiqueta: "/x", datos: { ruta: "/x" } });
    expect(h.puedeRehacer()).toBe(true);
    expect(h.etiquetaRehacer()).toBe("A");
    h.rehacer();
    expect(log).toEqual(["-A", "+A"]);
    expect(h.etiquetaDeshacer()).toBe("A");
  });

  it("avisa a los suscriptores cuando cambia lo que se puede deshacer", () => {
    const h = crearHistorialAcciones({ tope: 50 });
    let avisos = 0;
    const quitar = h.suscribir(() => avisos++);
    h.registrar(reversible("A", []));
    h.deshacer();
    quitar();
    h.rehacer();
    expect(avisos).toBe(2);
  });
});
