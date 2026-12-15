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
  if (!opciones.activo || opciones.volumen <= 0) return null;
  if (opciones.movimientoReducido && evento.alcance !== 'privado') return null;
  if (evento.alcance === 'privado' && opciones.esPropio !== 'true') return null;

  const posN = posNodo.posicion ?? [0, 0, 0];
  const posC = camara.posicion ?? [0, 0, 0];

  const dx = posN[0] - posC[0];
  const dy = posN[1] - posC[1];
  const dz = posN[2] - posC[2];
  const distancia = Math.hypot(dx, dy, dz);

  const paneo = Math.max(-1, Math.min(1, dx / 10));
  const ganancia = (1 / (1 + distancia / 10)) * opciones.volumen;

  let frecuenciaHz = 440;
  if (evento.tipo.includes('nodo_creado')) frecuenciaHz = 523;
  else if (evento.tipo.includes('arista_creada')) frecuenciaHz = 659;
  else if (evento.tipo.includes('senal')) frecuenciaHz = 392;

  return {
    frecuenciaHz,
    ganancia,
    paneo,
    duracionMs: 200,
    forma: 'sine',
  };
}

export function limitarRafaga(planes: PlanSonido[], maxPorSegundo = 8): PlanSonido[] {
  return [...planes].sort((a, b) => b.ganancia - a.ganancia).slice(0, maxPorSegundo);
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
  gain: { value: number; setValueAtTime: (v: number, t: number) => void; linearRampToValueAtTime: (v: number, t: number) => void; exponentialRampToValueAtTime: (v: number, t: number) => void };
  connect: (dest: unknown) => void;
  disconnect: () => void;
}

export interface PannerFalso {
  pan: { value: number; setValueAtTime: (v: number, t: number) => void };
  connect: (dest: unknown) => void;
  disconnect: () => void;
}

export function reproducirPlan(ctx: CtxAudioFalso, plan: PlanSonido): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const panner = ctx.createStereoPanner();

  osc.type = plan.forma;
  osc.frequency.value = plan.frecuenciaHz;
  panner.pan.setValueAtTime(plan.paneo, ctx.currentTime);

  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(plan.ganancia, ctx.currentTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + plan.duracionMs / 1000);

  osc.connect(gain);
  gain.connect(panner);
  panner.connect(ctx.destination);

  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + plan.duracionMs / 1000);
}