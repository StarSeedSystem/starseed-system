export type TareaAstraura = 'chat' | 'escritura' | 'produccion' | 'prueba';

export interface AsignacionModelo {
  modelo: string;
  proveedor: string;
  fallbackAplicado: boolean;
  motivo: string;
}

export function elegirModelo(tarea: TareaAstraura, ramDisponible: number): AsignacionModelo {
  if (ramDisponible < 4) {
    if (tarea === 'chat') {
      return {
        modelo: 'gemini-3.8-flash-bajo',
        proveedor: 'gemini',
        fallbackAplicado: true,
        motivo: 'RAM menor a 4GB, fallback de emergencia a flash-bajo'
      };
    }
    if (tarea === 'escritura') {
      return {
        modelo: 'gemini-flash-lite',
        proveedor: 'gemini',
        fallbackAplicado: true,
        motivo: 'RAM menor a 4GB, fallback por memoria limitada'
      };
    }
    if (tarea === 'produccion') {
      return {
        modelo: 'gemini-flash-lite',
        proveedor: 'gemini',
        fallbackAplicado: true,
        motivo: 'RAM menor a 4GB insuficiente para produccion, usando flash-lite'
      };
    }
    return {
      modelo: 'gemini-3.8-flash-bajo',
      proveedor: 'gemini',
      fallbackAplicado: true,
      motivo: 'RAM menor a 4GB, prueba asignada a flash-bajo'
    };
  }

  switch (tarea) {
    case 'chat':
      return {
        modelo: 'aurora-prime',
        proveedor: 'astraura-158',
        fallbackAplicado: false,
        motivo: 'Chat vivo asignado a modelo mencionado en metagenesis.md'
      };
    case 'escritura':
      return {
        modelo: 'gemini-flash-lite',
        proveedor: 'gemini',
        fallbackAplicado: false,
        motivo: 'Escritura asignada a gemini-flash-lite como flujo principal'
      };
    case 'produccion':
      return {
        modelo: 'gemini-4-neo',
        proveedor: 'gemini',
        fallbackAplicado: false,
        motivo: 'Produccion asignada a gemini-4-neo'
      };
    case 'prueba':
      return {
        modelo: 'gemini-3.8-flash-bajo',
        proveedor: 'gemini',
        fallbackAplicado: false,
        motivo: 'Pruebas asignadas a gemini-3.8-flash-bajo'
      };
    default:
      return {
        modelo: 'gemini-3.8-flash-bajo',
        proveedor: 'gemini',
        fallbackAplicado: false,
        motivo: 'Tarea por defecto asignada a flash-bajo'
      };
  }
}
