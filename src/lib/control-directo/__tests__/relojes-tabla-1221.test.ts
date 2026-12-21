import { describe, it, expect } from "vitest";
import { tablaTiempos, resumenTiempos } from "../relojes-tabla";
import type { MarcasLinea } from "../sesion-turnos";

describe("relojes-tabla-1221", () => {
  it("calcula mediana y p95 correctamente con 5 líneas conocidas", () => {
    const líneas = [
      { texto: "L1", marcas: { cuadro: 100, peticion: 150, cabeceras: 200, inicioLinea: 300, finLinea: 400, enviada: 500, respuesta: 600, retorno: 700 } as MarcasLinea },
      { texto: "L2", marcas: { cuadro: 100, peticion: 160, cabeceras: 210, inicioLinea: 310, finLinea: 410, enviada: 510, respuesta: 610, retorno: 710 } as MarcasLinea },
      { texto: "L3", marcas: { cuadro: 100, peticion: 170, cabeceras: 220, inicioLinea: 320, finLinea: 420, enviada: 520, respuesta: 620, retorno: 720 } as MarcasLinea },
      { texto: "L4", marcas: { cuadro: 100, peticion: 180, cabeceras: 230, inicioLinea: 330, finLinea: 430, enviada: 530, respuesta: 630, retorno: 730 } as MarcasLinea },
      { texto: "L5", marcas: { cuadro: 100, peticion: 190, cabeceras: 240, inicioLinea: 340, finLinea: 440, enviada: 540, respuesta: 640, retorno: 740 } as MarcasLinea },
    ];

    const tabla = tablaTiempos(líneas);
    expect(tabla.length).toBe(5);

    const resumen = resumenTiempos(líneas);
    // Mediana observacion: 50, 60, 70, 80, 90 -> 70
    expect(resumen.mediana.observacion).toBe(70);
    // p95: índice floor(5 * 0.95) = 4 (el 5º valor) -> 90
    expect(resumen.p95.observacion).toBe(90);
  });

  it("una línea sin respuesta da — (null) y no rompe la mediana", () => {
    const líneas = [
      { texto: "L1", marcas: { cuadro: 100, peticion: 150, cabeceras: 200, inicioLinea: 300, finLinea: 400, enviada: 500, respuesta: null, retorno: null } as MarcasLinea },
      { texto: "L2", marcas: { cuadro: 100, peticion: 160, cabeceras: 210, inicioLinea: 310, finLinea: 410, enviada: 510, respuesta: 610, retorno: 710 } as MarcasLinea },
    ];

    const resumen = resumenTiempos(líneas);
    // Para mediana de respuesta: L1 es null, L2 es 100. Mediana es 100.
    expect(resumen.mediana.respuesta).toBe(100);
  });

  it("inferencia de 1500 ms en la primera línea marca pasa:false", () => {
    // Objetivo: primera línea del planificador < 1 s (inferencia + ¿transporte?)
    // Adaptado de contrato: inferencia < 1000 ms local (se entiende por 'primera línea del planificador')
    // El test pide inferencia de 1500 ms -> pasa:false.
    
    // Necesitamos pasar marcas donde inferencia sea 1500ms
    // inferencia = cabeceras -> inicioLinea
    const marcas = { cuadro: 0, peticion: 100, cabeceras: 200, inicioLinea: 1700, finLinea: 1800, enviada: 1900, respuesta: 2000, retorno: 2100 } as MarcasLinea;
    const tabla = tablaTiempos([{ texto: "L1", marcas }]);
    
    // Nuestro verificarPasa actual es muy simple. Hay que implementarlo correctamente.
    // tablaTiempos usa verificarPasa internamente.
    expect(tabla[0].pasa).toBe(false);
  });
});
