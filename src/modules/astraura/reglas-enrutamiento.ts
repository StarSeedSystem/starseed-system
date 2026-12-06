/**
 * ═══════════════════════════════════════════════════════════════════════════
 * REGLAS DE ENRUTAMIENTO ASTRAURA IA
 * ---------------------------------------------------------------------------
 * Define las reglas de asignación de modelos según tipo de tarea y disponibilidad
 * de memoria/contexto. Parte del sistema gratuito-primero con relevo automático.
 *
 * Tipos de tarea:
 *   - chat:     Conversación vivo (interacción en tiempo real)
 *   - escritura: Generación de texto/contenido
 *   - produccion: Creación final de alta calidad
 *   - prueba:   Análisis, verificación y tareas de razonamiento
 * ═══════════════════════════════════════════════════════════════════════════
 */

export type TipoTarea = "chat" | "escritura" | "produccion" | "prueba";

export interface ResultadoEnrutamiento {
  modelo: string;
  fuente: string;
  razon: string;
}

const REGISTRO_MODELOS: Record<string, {
  modelo: string;
  fuente: string;
  contextoMaximo?: number;
}> = {
  "gemini-flash-lite": {
    modelo: "gemini-flash-lite",
    fuente: "gemini",
    contextoMaximo: 1048576,
  },
  "gemini-4-neo": {
    modelo: "gemini-4-neo",
    fuente: "gemini",
    contextoMaximo: 2097152,
  },
  "gemini-3.8-flash-bajo": {
    modelo: "gemini-3.8-flash-bajo",
    fuente: "gemini",
    contextoMaximo: 131072,
  },
  "minimax-m3.1-flash": {
    modelo: "minimax-m3.1-flash",
    fuente: "nim",
    contextoMaximo: 131072,
  },
};

const REGLAS_POR_TAREA: Record<TipoTarea, {
  modeloId: string;
  prioridad: number;
  descripcion: string;
}> = {
  chat: {
    modeloId: "gemini-flash-lite",
    prioridad: 1,
    descripcion: "Modelo rápido para interacción en tiempo real",
  },
  escritura: {
    modeloId: "minimax-m3.1-flash",
    prioridad: 2,
    descripcion: "Modelo especializado para generación de texto",
  },
  produccion: {
    modeloId: "gemini-4-neo",
    prioridad: 3,
    descripcion: "Modelo de alta calidad para producción",
  },
  prueba: {
    modeloId: "gemini-3.8-flash-bajo",
    prioridad: 2,
    descripcion: "Modelo eficiente para razonamiento y análisis",
  },
};

const MEMORIA_MINIMA = 256;

export function elegirModelo(tarea: TipoTarea, ramDisponible: number): ResultadoEnrutamiento {
  if (!['chat', 'escritura', 'produccion', 'prueba'].includes(tarea)) {
    throw new Error(`Tipo de tarea inválido: ${tarea}`);
  }

  if (ramDisponible < 0) {
    throw new Error(`Memoria no puede ser negativa: ${ramDisponible}`);
  }

  if (ramDisponible < MEMORIA_MINIMA) {
    return {
      modelo: "gemini-flash-lite",
      fuente: "gemini",
      razon: "Fallback por memoria reducida",
    };
  }

  const regla = REGLAS_POR_TAREA[tarea];
  const modeloInfo = REGISTRO_MODELOS[regla.modeloId];
  
  if (!modeloInfo) {
    throw new Error(`Modelo no encontrado en el registro: ${regla.modeloId}`);
  }

  return {
    modelo: regla.modeloId,
    fuente: modeloInfo.fuente,
    razon: regla.descripcion,
  };
}