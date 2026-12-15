import { describe, it, expect } from "vitest";
import { botonesDeEstaNeurona } from "@/lib/metagenesis/colmena-tarjeta";
import type { NodoVista, OrdenVista } from "@/lib/metagenesis/remoto-nodos";

describe("botonesDeEstaNeurona", () => {
  const nodoEjemplo: NodoVista = {
    nodo: "nodo-local",
    medio: "mac",
    etiqueta: "Mac de desarrollo",
    modo: "real",
    vivo: true,
    lider: false,
    hace_ms: 100,
    puntos: 1,
    orquestadores: [],
    caidos: [],
    disco_gb: 100,
    ram_libre_mb: 4000,
    trabajo: {},
    enCurso: [],
    contenedor: { activo: false, agentes: 2, apto: true, motivo: "" },
    relevo: true,
    informaTrabajo: true,
  };

  it("idLocal es nulo o vacío", () => {
    const res1 = botonesDeEstaNeurona([nodoEjemplo], null, [], Date.now());
    expect(res1.encontrada).toBe(false);
    expect(res1.botones.desconectar.visible).toBe(false);
    expect(res1.explicacion).toBe("Esta neurona aún no se ha identificado como nodo.");

    const res2 = botonesDeEstaNeurona([nodoEjemplo], "   ", [], Date.now());
    expect(res2.encontrada).toBe(false);
    expect(res2.explicacion).toBe("Esta neurona aún no se ha identificado como nodo.");
  });

  it("idLocal ausente en los nodos", () => {
    const res = botonesDeEstaNeurona([nodoEjemplo], "nodo-inexistente", [], Date.now());
    expect(res.encontrada).toBe(false);
    expect(res.nodo).toBeNull();
    expect(res.explicacion).toBe("Esta neurona todavía no aparece entre los nodos del enjambre.");
  });

  it("idLocal presente con espacios alrededor", () => {
    const res = botonesDeEstaNeurona([nodoEjemplo], "  nodo-local  ", [], Date.now());
    expect(res.encontrada).toBe(true);
    expect(res.nodo?.nodo).toBe("nodo-local");
    expect(res.explicacion).toBeNull();
    expect(res.botones.desconectar.visible).toBe(true);
  });

  it("idLocal presente con una orden pendiente", () => {
    const ahora = 1000000;
    const ordenes: OrdenVista[] = [
      {
        clave: "abc",
        accion: "desconectar",
        para: "nodo-local",
        t: ahora - 1000,
        estado: "pendiente",
        resultado: "",
        nodo: null,
      },
    ];
    const res = botonesDeEstaNeurona([nodoEjemplo], "nodo-local", ordenes, ahora);
    expect(res.encontrada).toBe(true);
    expect(res.botones.desconectar.visible).toBe(true);
    expect(res.botones.desconectar.etiqueta).toBe("Desconectando…");
  });
});
