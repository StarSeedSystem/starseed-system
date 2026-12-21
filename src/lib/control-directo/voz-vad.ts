/* Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar) */
import { nivelDbTramo } from "@/lib/aurora/interrumpir-por-voz";
import { prepararAudio } from "@/lib/aurora/stt-oss/oido-flujo";

export interface OpcionesDetectorHabla {
  umbralDb?: number; // por defecto -55 dBFS
  margenDb?: number; // histéresis
  bloqueMs?: number; // por defecto 30 ms
  bloquesInicioHabla?: number; // N bloques sobre umbral
  bloquesSilencioConsecutivos?: number; // N bloques bajo umbral para cerrar
  bloquesSilencioFin?: number; // N bloques bajo umbral para cerrar
  topeMs?: number; // 120 s = 120000 ms
}

export interface EstadoDetectorHabla {
  hablando: boolean;
  bloquesHablaConsecutivos: number;
  bloquesSilencioConsecutivos: number;
  msAcumulados: number;
  motivoFin?: "silencio" | "tope" | null;
}

export interface VeredictoDetectorHabla {
  hablando: boolean;
  inicioDetectado: boolean;
  finDetectado: boolean;
  motivoFin?: "silencio" | "tope" | null;
  nivelDb: number;
  estado: EstadoDetectorHabla;
}

export interface DetectorHabla {
  procesarBloque: (muestras: Float32Array, sampleRate?: number) => VeredictoDetectorHabla;
  reiniciar: () => void;
  prepararMuestras: (muestras: Float32Array, sampleRate: number) => Int16Array;
}

export function crearDetectorHabla(opciones: OpcionesDetectorHabla = {}): DetectorHabla {
  const umbral = opciones.umbralDb ?? -55;
  const margen = opciones.margenDb ?? 5;
  const bloqueMs = opciones.bloqueMs ?? 30;
  const bloquesInicio = opciones.bloquesInicioHabla ?? 2;
  const bloquesFin = opciones.bloquesSilencioConsecutivos ?? 15;
  const topeMs = opciones.topeMs ?? 120000;

  let estado: EstadoDetectorHabla = {
    hablando: false,
    bloquesHablaConsecutivos: 0,
    bloquesSilencioConsecutivos: 0,
    msAcumulados: 0,
    motivoFin: null,
  };

  return {
    reiniciar() {
      estado = {
        hablando: false,
        bloquesHablaConsecutivos: 0,
        bloquesSilencioConsecutivos: 0,
        msAcumulados: 0,
        motivoFin: null,
      };
    },
    prepararMuestras(muestras: Float32Array, sampleRate: number): Int16Array {
      return prepararAudio(muestras, sampleRate);
    },
    procesarBloque(muestras: Float32Array, sampleRate: number = 16000): VeredictoDetectorHabla {
      if (estado.motivoFin) {
        return {
          hablando: false,
          inicioDetectado: false,
          finDetectado: true,
          motivoFin: estado.motivoFin,
          nivelDb: -100,
          estado,
        };
      }

      const pcm = prepararAudio(muestras, sampleRate);
      const float32 = new Float32Array(pcm.length);
      for (let i = 0; i < pcm.length; i++) {
        float32[i] = pcm[i] / (pcm[i] < 0 ? 0x8000 : 0x7fff);
      }
      const nivel = nivelDbTramo(float32);

      let inicioDetectado = false;
      let finDetectado = false;

      if (nivel >= umbral) {
        estado.bloquesSilencioConsecutivos = 0;
        if (!estado.hablando) {
          estado.bloquesHablaConsecutivos++;
          if (estado.bloquesHablaConsecutivos >= bloquesInicio) {
            estado.hablando = true;
            inicioDetectado = true;
            estado.msAcumulados = 0;
          }
        }
      } else if (nivel < umbral - margen) {
        estado.bloquesHablaConsecutivos = 0;
        if (estado.hablando) {
          estado.bloquesSilencioConsecutivos++;
          if (estado.bloquesSilencioConsecutivos >= bloquesFin) {
            estado.hablando = false;
            finDetectado = true;
            estado.motivoFin = "silencio";
          }
        }
      } else {
        if (estado.hablando) {
          estado.bloquesSilencioConsecutivos++;
          if (estado.bloquesSilencioConsecutivos >= bloquesFin) {
            estado.hablando = false;
            finDetectado = true;
            estado.motivoFin = "silencio";
          }
        } else {
          estado.bloquesHablaConsecutivos = 0;
        }
      }

      if (estado.hablando) {
        estado.msAcumulados += bloqueMs;
        if (estado.msAcumulados >= topeMs) {
          estado.hablando = false;
          finDetectado = true;
          estado.motivoFin = "tope";
        }
      }

      return {
        hablando: estado.hablando,
        inicioDetectado,
        finDetectado,
        motivoFin: estado.motivoFin,
        nivelDb: nivel,
        estado: { ...estado },
      };
    },
  };
}
