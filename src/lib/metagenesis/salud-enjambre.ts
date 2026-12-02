import type { Neurona } from './mensajeria/neuronas/datos-neurona';

interface EstadoSaludEnjambre {
  neuronas_activas: number;
  neuronas_inactivas: number;
  latencia_promedio_ms: number;
  mensajes_segundos: number;
  salud_general: number; // 0-100
}

interface MetricaNeurona {
  id: string;
  ultima_comunicacion: number;
  latencia: number;
  activa: boolean;
}

export type { EstadoSaludEnjambre, MetricaNeurona };

// Simulación de datos para pruebas
const neuronasMock: Neurona[] = [
  { id: '1', activa: true, ultima_comunicacion: Date.now(), latencia: 50 },
  { id: '2', activa: false, ultima_comunicacion: 0, latencia: 0 },
  { id: '3', activa: true, ultima_comunicacion: Date.now() - 1000, latencia: 100 },
];

// Función principal para monitoreo
export function monitoreaSaludEnjambre(neuronas: Neurona[]): EstadoSaludEnjambre {
  const ahora = Date.now();
  const neuronasActivas = neuronas.filter(n => n.activa).length;
  const neuronasInactivas = neuronas.length - neuronasActivas;

  // Simulación de latencia promedio (en un entorno real, esto vendría de mediciones reales)
  const latenciaPromedio = neuronas.reduce((sum, n) => sum + n.latencia, 0) / neuronas.length;

  // Simulación de mensajes por segundo (en un entorno real, esto vendría de un contador)
  const mensajesSegundos = Math.floor(Math.random() * 10);

  // Cálculo de salud general (0-100)
  const saludGeneral = Math.min(100, Math.max(0, neuronasActivas * 3 + mensajesSegundos * 2));

  return {
    neuronas_activas: neuronasActivas,
    neuronas_inactivas: neuronasInactivas,
    latencia_promedio_ms: latenciaPromedio,
    mensajes_segundos: mensajesSegundos,
    salud_general: saludGeneral,
  };
}