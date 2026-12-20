/**
 * Prueba de la Guía de Creación y Ajustes (GUI1218B-d2 / Parte 2).
 * Cubre el contrato 1218 de forma pura: Centro de Creación, Diseños, Proyectos,
 * Calendario, Biblioteca, Reseñas, Reportes y la Tabla de Pruebas.
 */
import { describe, it, expect } from "vitest";
import { PASOS_GUIA, pasoPorId } from "../guia-completa";

describe("Guía de Creación, Diseños y Proyectos (GUI1218B-d2)", () => {
  it("contiene los pasos de centro de creación, diseños, proyectos y calendario", () => {
    const centro = pasoPorId("centro-creacion");
    const disenosProyectos = pasoPorId("disenos-proyectos");
    const calendario = pasoPorId("calendario");
    const resenas = pasoPorId("resenas-reportes");
    const tablaPruebas = pasoPorId("tabla-pruebas");

    expect(centro).toBeDefined();
    expect(disenosProyectos).toBeDefined();
    expect(calendario).toBeDefined();
    expect(resenas).toBeDefined();
    expect(tablaPruebas).toBeDefined();

    expect(centro?.titulo).toMatch(/Centro de Creación/);
    expect(disenosProyectos?.titulo).toMatch(/Diseños y Proyectos/);
    expect(calendario?.titulo).toMatch(/Calendario/);
    expect(resenas?.titulo).toMatch(/Reseñas y reportes/);
    expect(tablaPruebas?.titulo).toMatch(/tabla de pruebas/);
  });

  it("permite buscar las entradas de la guía mediante filtros o claves de búsqueda", () => {
    const clavesBuscador = ["calendario", "centro de creación", "diseños", "proyectos", "reseñas", "tabla de pruebas"];
    for (const clave of clavesBuscador) {
      const encontrada = PASOS_GUIA.some(
        (p) =>
          p.titulo.toLowerCase().includes(clave.toLowerCase()) ||
          p.texto.toLowerCase().includes(clave.toLowerCase())
      );
      expect(encontrada, `El buscador debe encontrar la entrada para: ${clave}`).toBe(true);
    }
  });

  it("verifica propiedades puras y rutas de los pasos de creación", () => {
    const centro = pasoPorId("centro-creacion");
    expect(centro?.ruta).toBe("/crear");

    const cal = pasoPorId("calendario");
    expect(cal?.ruta).toBe("/calendario");

    const bib = pasoPorId("resenas-reportes");
    expect(bib?.ruta).toBe("/library");
  });
});
