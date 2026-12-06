import { describe, it, expect } from "vitest";
import { crearCanalMultitrayecto, type SubcanalArchivos } from "./canal-multitrayecto";

describe("canal-multitrayecto", () => {
  it("debe repartir trozos entre enlaces disponibles", () => {
    const log: string[] = [];
    const sub1: SubcanalArchivos = {
      id: "enlace1",
      canal: {
        enviar: (t) => { log.push(`1:${t}`); return true; },
        tamanoTrozo: () => 16384,
        alMensaje: () => () => {},
      },
      capacidadKbps: 1000,
    };
    const sub2: SubcanalArchivos = {
      id: "enlace2",
      canal: {
        enviar: (t) => { log.push(`2:${t}`); return true; },
        tamanoTrozo: () => 16384,
        alMensaje: () => () => {},
      },
      capacidadKbps: 1000,
    };

    const canal = crearCanalMultitrayecto([sub1, sub2]);
    const trozo = '{"t":"archivo.chunk"}test';
    
    // Enviar varios trozos para ver si se reparte
    canal.enviar(trozo);
    canal.enviar(trozo);
    
    expect(log.length).toBe(2);
    expect(log[0].startsWith("1:") || log[0].startsWith("2:")).toBe(true);
    expect(log[1].startsWith("1:") || log[1].startsWith("2:")).toBe(true);
    
    const reparto = canal.reparto();
    expect(reparto["enlace1"] + reparto["enlace2"]).toBe(2);
  });
});
