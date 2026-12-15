import { Evento, AlcanceNodo } from './modelo';

export type FormaOnda = 'sine' | 'square' | 'sawtooth' | 'triangle' | 'pulse';

export interface PlanSonido {
  frecuenciaHz: number;
  ganancia: number;
  paneo: number;
  duracionMs: number;
  forma: FormaOnda;
}

export interface OpcionesSonido {
  activo: boolean;
  volumen: number;
  movimientoReducido?: boolean;
  esPropio?: string;
}

export interface DatosNodo {
  posicion?: [number, number, number];
}

export interface CameraData {
  posicion?: [number, number, number];
}

export function planSonido(
  evento: Evento,
  posNodo: DatosNodo,
  camara: CameraData,
  opciones: OpcionesSonido
): PlanSonido | null {
  return null;
}

export function limitarRafaga(planes: PlanSonido[], maxPorSegundo = 8): PlanSonido[] {
  return [...planes];
}

export interface CtxAudioFalso {
  createOscillator: () => OsciladorFalso;
  createGain: () => GananciaFalsa;
  createStereoPanner: () => PannerFalso;
  currentTime: number;
  destination: unknown;
}

export interface OsciladorFalso {
  type: FormaOnda;
  frequency: { value: number };
  connect: (dest: unknown) => void;
  disconnect: () => void;
  start: (when?: number) => void;
  stop: (when?: number) => void;
}

export interface GananciaFalsa {
  gain: { value: number; setValueAtTime: (v: number) => void; linearRampToValueAtTime: (v: number, t: number) => void; exponentialRampToValueAtTime: (v: number, t: number) => void };
  connect: (dest: unknown) => void;
  disconnect: () => void;
}

export interface PannerFalso {
  pan: { value: number; setValueAtTime: (v: number) => void };
  connect: (dest: unknown) => void;
  disconnect: () => void;
}

export type PlanConCtx = Omit<PlanSonido, 'forma'> & { forma: FormaOnda };

export function reproducirPlan(ctx: CtxAudioFalso, plan: PlanSonido): void {}