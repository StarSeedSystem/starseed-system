import { describe, it, expect } from "vitest";
import {
  type AlmacenTexto, type EstadoNeuronaSync, claveSync, guardarEstadoSync,
  cargarEstadoSync, olvidarEstadoSync, MAX_COLA, MAX_CONFLICTOS, MAX_BYTES,
} from "../almacen-sincronia-neurona";
import { crearEstadoNeuronaSync } from "../sincronia-neurona";

function crearAlmacen(): AlmacenTexto & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    leer: (clave) => datos.get(clave) ?? null,
    escribir: (clave, valor) => datos.set(clave, valor),
    borrar: (clave) => datos.delete(clave),
  };
}

function estadoCompleto(): EstadoNeuronaSync {
  const estado = crearEstadoNeuronaSync("n1", "a1");
  estado.campos.tema = { valor: "oscuro", timestamp: 1000, aparatoId: "a1" };
  estado.colaPendiente.push({ id: "c1", campo: "tema", valor: "oscuro", timestamp: 1000, intentos: 0 });
  estado.conflictos.push({
    campo: "tema", valorLocal: "claro", valorRemoto: "oscuro",
    timestampLocal: 1000, timestampRemoto: 1000, resueltoEn: 1100,
  });
  return estado;
}

describe("almacén de sincronía de neurona", () => {
  it("usa una clave propia de la neurona y el aparato", () => {
    expect(claveSync("n1", "a1")).toBe("starseed.neurona-sync.v1.n1.a1");
    expect(MAX_COLA).toBe(500);
    expect(MAX_CONFLICTOS).toBe(100);
    expect(MAX_BYTES).toBe(512 * 1024);
  });
  it("guarda y recupera campos, cola y conflictos", () => {
    const almacen = crearAlmacen();
    const estado = estadoCompleto();
    expect(guardarEstadoSync(almacen, estado)).toBe(true);
    expect(cargarEstadoSync(almacen, "n1", "a1")).toEqual(estado);
  });
  it("devuelve un estado nuevo si el JSON está corrupto", () => {
    const almacen = crearAlmacen();
    almacen.escribir(claveSync("n1", "a1"), "{roto");
    expect(cargarEstadoSync(almacen, "n1", "a1")).toEqual(
      crearEstadoNeuronaSync("n1", "a1"),
    );
  });
  it("devuelve un estado nuevo si pertenece a otra neurona u otro aparato", () => {
    const almacen = crearAlmacen();
    const estado = estadoCompleto();
    almacen.escribir(claveSync("n1", "a1"), JSON.stringify({ ...estado, neuronaId: "n2" }));
    expect(cargarEstadoSync(almacen, "n1", "a1")).toEqual(crearEstadoNeuronaSync("n1", "a1"));

    almacen.escribir(claveSync("n1", "a1"), JSON.stringify({ ...estado, aparatoId: "a2" }));
    expect(cargarEstadoSync(almacen, "n1", "a1")).toEqual(crearEstadoNeuronaSync("n1", "a1"));
  });
  it("recorta una cola de 800 cambios y conserva los 500 más recientes", () => {
    const almacen = crearAlmacen();
    const estado = estadoCompleto();
    estado.colaPendiente = Array.from({ length: 800 }, (_, indice) => ({
      id: `c${indice}`, campo: "tema", valor: indice, timestamp: indice, intentos: 0,
    }));
    estado.conflictos = Array.from({ length: 120 }, (_, indice) => ({
      campo: "tema", valorLocal: indice, valorRemoto: indice, timestampLocal: indice,
      timestampRemoto: indice, resueltoEn: indice + 1,
    }));

    expect(guardarEstadoSync(almacen, estado)).toBe(true);
    const cargado = cargarEstadoSync(almacen, "n1", "a1");
    expect(cargado.colaPendiente).toHaveLength(500);
    expect(cargado.colaPendiente[0].id).toBe("c300");
    expect(cargado.colaPendiente[499].id).toBe("c799");
    expect(cargado.conflictos).toHaveLength(100);
    expect(cargado.conflictos[0].valorLocal).toBe(20);
    expect(cargado.conflictos[99].valorLocal).toBe(119);
  });
  it("descarta campos con fecha o aparato inválidos", () => {
    const almacen = crearAlmacen();
    almacen.escribir(claveSync("n1", "a1"), JSON.stringify({
      neuronaId: "n1", aparatoId: "a1",
      campos: { bueno: { valor: 1, timestamp: 10, aparatoId: "a1" },
        sinFecha: { valor: 2, timestamp: null, aparatoId: "a1" },
        sinAparato: { valor: 3, timestamp: 20, aparatoId: 7 } },
      colaPendiente: [
        { id: "c1", campo: "x", valor: 1, timestamp: 10, intentos: 0 },
        { id: "c2", campo: "x", valor: 2, timestamp: null, intentos: 0 },
      ], conflictos: [],
    }));
    const cargado = cargarEstadoSync(almacen, "n1", "a1");
    expect(Object.keys(cargado.campos)).toEqual(["bueno"]);
    expect(cargado.colaPendiente).toHaveLength(1);
  });
  it("recorta los cambios antiguos y falla si el estado no cabe", () => {
    const almacen = crearAlmacen();
    const estado = estadoCompleto();
    estado.colaPendiente = Array.from({ length: 300 }, (_, indice) => ({
      id: `c${indice}`, campo: "x", valor: "x".repeat(2000), timestamp: indice, intentos: 0,
    }));
    expect(guardarEstadoSync(almacen, estado)).toBe(true);
    const cargado = cargarEstadoSync(almacen, "n1", "a1");
    expect(cargado.colaPendiente.length).toBeLessThan(300);
    expect(cargado.colaPendiente[cargado.colaPendiente.length - 1].id).toBe("c299");
    const enorme = estadoCompleto();
    enorme.campos.tema = { valor: "x".repeat(MAX_BYTES), timestamp: 1, aparatoId: "a1" };
    expect(guardarEstadoSync(almacen, enorme)).toBe(false);
  });
  it("devuelve false si el almacén lanza", () => {
    const almacen: AlmacenTexto = {
      leer: () => null, escribir: () => { throw new Error("fallo"); },
    };
    expect(guardarEstadoSync(almacen, estadoCompleto())).toBe(false);
  });
  it("olvida el estado guardado", () => {
    const almacen = crearAlmacen();
    guardarEstadoSync(almacen, estadoCompleto());
    olvidarEstadoSync(almacen, "n1", "a1");
    expect(almacen.datos.has(claveSync("n1", "a1"))).toBe(false);
  });
});
