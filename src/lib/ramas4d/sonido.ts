import { Evento } from './modelo';

export type FormaOnda = 'sine' | 'square' | 'sawtooth' | 'triangle' | 'pulse';

export interface Posicion3D {
  x: number;
  y: number;
  z: number;
}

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
  esPropio?: boolean;
}

const FRECUENCIAS: Record<string, number> = {
  nodo_creado: 523,
  arista_creada: 659,
  senal: 392,
};

const BASE_FRECUENCIA = 440;

export function planSonido(
  evento: Evento,
  posNodo: Posicion3D,
  camara: Posicion3D,
  opciones: OpcionesSonido
): PlanSonido | null {
  if (!opciones.activo || opciones.volumen === 0) {
    return null;
  }

  if (evento.alcance === 'privado' && !opciones.esPropio) {
    return null;
  }

  if (opciones.movimientoReducido) {
    return null;
  }

  const dx = posNodo.x - camara.x;
  const dy = posNodo.y - camara.y;
  const dz = posNodo.z - camara.z;
  const distancia = Math.sqrt(dx * dx + dy * dy + dz * dz);

  const paneo = Math.max(-1, Math.min(1, dx / (distancia + 1)));

  const gananciaBase = 1 / (1 + distancia / 10);
  const ganancia = gananciaBase * opciones.volumen;

  let frecuencia: number;
  if (FRECUENCIAS[evento.tipo]) {
    frecuencia = FRECUENCIAS[evento.tipo];
  } else {
    frecuencia = BASE_FRECUENCIA;
  }

  const duracionMs = 500;

  return {
    frecuenciaHz: frecuencia,
    ganancia,
    paneo,
    duracionMs,
    forma: 'sine',
  };
}

export interface ContextoAudioSimulado {
  createOscillator: () => { type: string; frequency: { setValueAtTime: (value: number, time: number) => void }; connect: (target: unknown) => void; start: (time: number) => void; stop: (time: number) => void };
  createGain: () => { gain: { setValueAtTime: (value: number, time: number) => void; exponentialRampToValueAtTime: (value: number, time: number) => void }; connect: (target: unknown) => void };
  createStereoPanner: () => { pan: { setValueAtTime: (value: number, time: number) => void }; connect: (target: unknown) => void };
  currentTime: number;
  destination: unknown;
}

export function reproducirPlan(
  ctx: Pick<ContextoAudioSimulado, 'createOscillator' | 'createGain' | 'createStereoPanner' | 'currentTime' | 'destination'>,
  plan: PlanSonido
): void {
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();
  const panner = ctx.createStereoPanner();

  osc.type = plan.forma;
  osc.frequency.setValueAtTime(plan.frecuenciaHz, ctx.currentTime);

  gainNode.gain.setValueAtTime(0, ctx.currentTime);
  gainNode.gain.exponentialRampToValueAtTime(plan.ganancia, ctx.currentTime + 0.01);
  gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + plan.duracionMs / 1000);

  panner.pan.setValueAtTime(plan.paneo, ctx.currentTime);

  osc.connect(gainNode);
  gainNode.connect(panner);
  panner.connect(ctx.destination);

  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + plan.duracionMs / 1000);
}

export function limitarRafaga(planes: PlanSonido[], maxPorSegundo = 8): PlanSonido[] {
  if (planes.length <= maxPorSegundo) {
    return [...planes];
  }

  const ordenados = [...planes].sort((a, b) => b.ganancia - a.ganancia);
  return ordenados.slice(0, maxPorSegundo);
}