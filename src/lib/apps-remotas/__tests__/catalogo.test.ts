import { afterEach, describe, expect, it } from "vitest";
import { adjuntarCatalogo, catalogosRemotos, guardarPrestables, leerMensajeCatalogo, limpiarNombres } from "../catalogo";
import { parDeMallas } from "./malla-falsa";

const bajas: (() => void)[] = [];
afterEach(() => {
  for (const b of bajas.splice(0)) b();
  guardarPrestables([]);
});

describe("catálogo de apps entre neuronas", () => {
  it("la neurona que presta anuncia solo lo marcado, los cambios llegan y al irse se olvida", () => {
    const { tableta, mac, cortarEnlace } = parDeMallas();
    guardarPrestables(["Notas"]);
    // La tableta no presta (no es app de escritorio): pregunta y no anuncia nada.
    bajas.push(adjuntarCatalogo(tableta, { esPropia: () => true, puedePrestar: () => false }));
    bajas.push(adjuntarCatalogo(mac, { esPropia: () => true, puedePrestar: () => true, nucleos: () => 8 }));
    expect([...catalogosRemotos()]).toEqual([["mac", { apps: ["Notas"], nucleos: 8 }]]);
    guardarPrestables(["Notas", "Safari"]);
    expect(catalogosRemotos().get("mac")?.apps).toEqual(["Notas", "Safari"]);
    cortarEnlace();
    expect(catalogosRemotos().size).toBe(0);
  });

  it("a una neurona que no es de la cuenta no se le dice nada ni se le cree", () => {
    const { tableta, mac } = parDeMallas();
    guardarPrestables(["Notas"]);
    const oidos: string[] = [];
    tableta.onPeer({ onMessage: (_de, d) => { oidos.push(d); } });
    bajas.push(adjuntarCatalogo(mac, { esPropia: () => false, puedePrestar: () => true }));
    tableta.sendToPeer("mac", JSON.stringify({ t: "ventana.catalogo.pedir" }));
    tableta.sendToPeer("mac", JSON.stringify({ t: "ventana.catalogo", apps: ["Falsa"] }));
    expect(oidos).toEqual([]);
    expect(catalogosRemotos().size).toBe(0);
  });

  it("limpia nombres y descarta mensajes ajenos", () => {
    expect(limpiarNombres([" Notas ", "Notas", "", 3, "x".repeat(200)])).toEqual(["Notas"]);
    expect(leerMensajeCatalogo("{roto ventana.catalogo")).toBeNull();
    expect(leerMensajeCatalogo('{"t":"otra"}')).toBeNull();
  });
});
