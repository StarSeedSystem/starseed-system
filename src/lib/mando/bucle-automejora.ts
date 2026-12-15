export type FaseBucle = 
  | "espera-candidata" 
  | "promoviendo" 
  | "actualizando" 
  | "precondiciones" 
  | "probando" 
  | "evaluando" 
  | "verde" 
  | "analizando" 
  | "esperando-integracion" 
  | "parado";

export interface VistaBucle {
  fase: FaseBucle | "desconocida";
  titulo: string;
  explicacion: string;
  iteracion: number;
  maxIteraciones: 8;
  progreso: number;
  parado: boolean;
  motivoParo: string | null;
  accionDelDueno: string | null;
}

const ORDEN_FASES: Record<FaseBucle, number> = {
  "espera-candidata": 0,
  "promoviendo": 1,
  "actualizando": 2,
  "precondiciones": 3,
  "probando": 4,
  "evaluando": 5,
  "analizando": 5,
  "verde": 6,
  "esperando-integracion": 7,
  "parado": -1,
};

const TITULOS: Record<FaseBucle, string> = {
  "espera-candidata": "Buscando cambios",
  "promoviendo": "Preparando versión",
  "actualizando": "Actualizando aparatos",
  "precondiciones": "Comprobando entorno",
  "probando": "Ejecutando pruebas",
  "evaluando": "Analizando resultados",
  "analizando": "Buscando mejoras",
  "verde": "Todo en verde",
  "esperando-integracion": "Lista para aprobar",
  "parado": "Bucle detenido",
};

const EXPLICACIONES: Record<FaseBucle, string> = {
  "espera-candidata": "Esperando una nueva candidata o cambios en el código.",
  "promoviendo": "Publicando la capa de prueba para la red.",
  "actualizando": "Esperando a que todos los aparatos reciban la nueva versión.",
  "precondiciones": "Verificando espacio en disco y conexión de los nodos.",
  "probando": "La batería de pruebas está en marcha en la malla.",
  "evaluando": "Calculando umbrales y verificando la estabilidad.",
  "analizando": "Agentes locales proponen arreglos para los fallos detectados.",
  "verde": "La versión pasó todas las pruebas; falta tu aprobación.",
  "esperando-integracion": "Las mejoras se han integrado. Esperando cierre de versión.",
  "parado": "El bucle se detuvo.",
};

function esFaseBucle(f: string): f is FaseBucle {
  return f in ORDEN_FASES;
}

export function vistaBucle(estado: unknown): VistaBucle {
  const d = (typeof estado === "object" && estado !== null ? estado : {}) as Record<string, unknown>;
  
  const faseBruta = String(d.fase || "");
  const fase: FaseBucle | "desconocida" = esFaseBucle(faseBruta) ? faseBruta : "desconocida";
  
  const iteracionBruta = Number(d.iteracion);
  const iteracion = isNaN(iteracionBruta) || iteracionBruta < 0 ? 0 : iteracionBruta;

  const parado = fase === "parado";
  let motivoParo: string | null = null;
  if (parado) {
    motivoParo = typeof d.motivo === "string" ? d.motivo : "Se detuvo el bucle.";
  }

  let progreso = 0;
  if (fase !== "desconocida") {
    if (fase === "parado") {
      const faseAnteriorBruta = String(d.faseAnterior || "");
      const faseAnterior = esFaseBucle(faseAnteriorBruta) ? faseAnteriorBruta : null;
      if (faseAnterior && faseAnterior !== "parado") {
        progreso = ORDEN_FASES[faseAnterior] / 7;
      }
    } else {
      progreso = ORDEN_FASES[fase] / 7;
    }
  }

  let accionDelDueno: string | null = null;
  if (fase === "verde" || fase === "esperando-integracion") {
    accionDelDueno = "Revisa y aprueba la versión cuando quieras.";
  }

  return {
    fase,
    titulo: fase !== "desconocida" ? TITULOS[fase] : "Sin datos del bucle",
    explicacion: fase !== "desconocida" ? EXPLICACIONES[fase] : "",
    iteracion,
    maxIteraciones: 8,
    progreso,
    parado,
    motivoParo,
    accionDelDueno,
  };
}
