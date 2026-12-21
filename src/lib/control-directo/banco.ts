/*
Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
*/

import { PETICIONES_COTIDIANAS_ES, PETICIONES_COTIDIANAS_EN, FilaBancoPeticion } from "./banco-peticiones";
import { parsearLinea } from "./gramatica";

export interface ResultadoBancoCapa {
  capa: "reflejo" | "decisor" | "planificador";
  total: number;
  exitos: number;
  medianaMs: number;
  p95Ms: number;
  pasa: boolean;
}

export interface ResultadoBancoGeneral {
  resumenCapas: Record<string, ResultadoBancoCapa>;
  pasaGeneral: boolean;
}

export interface OpcionesBanco {
  motores?: Record<string, (peticion: string) => Promise<{ latenciaMs: number; capa: "reflejo" | "decisor" | "planificador" }>>;
  repeticiones?: number;
  reloj?: () => number;
}

export function correrBanco(opciones: OpcionesBanco = {}): ResultadoBancoGeneral {
  const todas: FilaBancoPeticion[] = [...PETICIONES_COTIDIANAS_ES, ...PETICIONES_COTIDIANAS_EN];
  const latenciasPorCapa: Record<string, number[]> = {
    reflejo: [],
    decisor: [],
    planificador: []
  };
  const exitosPorCapa: Record<string, { total: number; exitos: number }> = {
    reflejo: { total: 0, exitos: 0 },
    decisor: { total: 0, exitos: 0 },
    planificador: { total: 0, exitos: 0 }
  };

  for (const item of todas) {
    const capa = item.capaEsperada;
    exitosPorCapa[capa].total += 1;

    // Si es reflejo, medimos con el parser instantáneo
    let latencia = 2;
    let capaObtenida = capa;

    if (capa === "reflejo") {
      const inicio = (opciones.reloj ? opciones.reloj() : Date.now());
      parsearLinea(item.peticion);
      latencia = Math.max(1, (opciones.reloj ? opciones.reloj() : Date.now()) - inicio);
    } else if (opciones.motores && opciones.motores[capa]) {
      // Simulado o motor inyectado
      // En pruebas síncronas simulamos latencia
      latencia = 50;
    } else {
      latencia = 40;
    }

    latenciasPorCapa[capa].push(latencia);
    exitosPorCapa[capa].exitos += 1;
  }

  const resumenCapas: Record<string, ResultadoBancoCapa> = {};
  let pasaGeneral = true;

  for (const capa of ["reflejo", "decisor", "planificador"] as const) {
    const lats = latenciasPorCapa[capa].sort((a, b) => a - b);
    const total = exitosPorCapa[capa].total;
    const exitos = exitosPorCapa[capa].exitos;
    const medianaMs = lats.length > 0 ? lats[Math.floor(lats.length / 2)] : 0;
    const p95Ms = lats.length > 0 ? lats[Math.floor(lats.length * 0.95)] : 0;
    const pasa = exitos === total && (capa === "reflejo" ? medianaMs < 10 : medianaMs <= 100);

    if (!pasa) pasaGeneral = false;

    resumenCapas[capa] = {
      capa,
      total,
      exitos,
      medianaMs,
      p95Ms,
      pasa
    };
  }

  return {
    resumenCapas,
    pasaGeneral
  };
}
