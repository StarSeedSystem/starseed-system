import { describe, it, expect, vi } from 'vitest';
import { Evento, AlcanceNodo } from '../modelo';
import {
  planSonido,
  limitarRafaga,
  reproducirPlan,
  type PlanSonido,
  type OpcionesSonido,
  type DatosNodo,
  type CameraData,
  type CtxAudioFalso,
  type OsciladorFalso,
  type GananciaFalsa,
  type PannerFalso,
} from '../sonido';

function crearEvento(overrides: Partial<Evento> = {}): Evento {
  return {
    t: Date.now(),
    tipo: 'nodo_creado',
    objetivo_id: 'test-nodo',
    es_arista: false,
    alcance: 'publico',
    ...overrides,
  };
}

function crearPosNodo(posicion: [number, number, number]): DatosNodo {
  return { posicion };
}

function crearCamara(posicion: [number, number, number]): CameraData {
  return { posicion };
}

function crearOpciones(overrides: Partial<OpcionesSonido> = {}): OpcionesSonido {
  return {
    activo: true,
    volumen: 0.5,
    ...overrides,
  };
}

function crearCtxFalso(): CtxAudioFalso {
  const llamadas: string[] = [];
  const oscilador: OsciladorFalso = {
    type: 'sine',
    frequency: { value: 440 },
    connect: vi.fn(() => { llamadas.push('osc.connect'); }),
    disconnect: vi.fn(() => { llamadas.push('osc.disconnect'); }),
    start: vi.fn(() => { llamadas.push('osc.start'); }),
    stop: vi.fn(() => { llamadas.push('osc.stop'); }),
  };
  const ganancia: GananciaFalsa = {
    gain: {
      value: 1,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    connect: vi.fn(() => { llamadas.push('gain.connect'); }),
    disconnect: vi.fn(() => { llamadas.push('gain.disconnect'); }),
  };
  const panner: PannerFalso = {
    pan: {
      value: 0,
      setValueAtTime: vi.fn(),
    },
    connect: vi.fn(() => { llamadas.push('panner.connect'); }),
    disconnect: vi.fn(() => { llamadas.push('panner.disconnect'); }),
  };
  return {
    createOscillator: vi.fn(() => oscilador),
    createGain: vi.fn(() => ganancia),
    createStereoPanner: vi.fn(() => panner),
    currentTime: 0,
    destination: {},
  };
}

describe('planSonido · casos nulos', () => {
  it('devuelve null cuando activo es false', () => {
    const evento = crearEvento();
    const posNodo = crearPosNodo([0, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones({ activo: false });
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan).toBeNull();
  });

  it('devuelve null cuando volumen es 0', () => {
    const evento = crearEvento();
    const posNodo = crearPosNodo([0, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones({ volumen: 0 });
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan).toBeNull();
  });

  it('devuelve null cuando alcance es privado y esPropio no coincide', () => {
    const evento = crearEvento({ alcance: 'privado' });
    const posNodo = crearPosNodo([0, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones({ esPropio: 'otro-usuario' });
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan).toBeNull();
  });

  it('devuelve null cuando movimientoReducido es true y alcance no es privado propio', () => {
    const evento = crearEvento({ alcance: 'publico' });
    const posNodo = crearPosNodo([0, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones({ movimientoReducido: true });
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan).toBeNull();
  });
});

describe('planSonido · paneo', () => {
  it('paneo -1 para nodo muy a la izquierda de la cámara', () => {
    const evento = crearEvento();
    const posNodo = crearPosNodo([-100, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones();
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan).not.toBeNull();
    expect(plan!.paneo).toBeLessThanOrEqual(-0.9);
  });

  it('paneo +1 para nodo muy a la derecha de la cámara', () => {
    const evento = crearEvento();
    const posNodo = crearPosNodo([100, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones();
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan).not.toBeNull();
    expect(plan!.paneo).toBeGreaterThanOrEqual(0.9);
  });
});

describe('planSonido · ganancia por distancia', () => {
  it('ganancia menor a mayor distancia', () => {
    const evento = crearEvento();
    const posCercano = crearPosNodo([5, 0, 0]);
    const posLejano = crearPosNodo([50, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones();
    const planCercano = planSonido(evento, posCercano, camara, opciones);
    const planLejano = planSonido(evento, posLejano, camara, opciones);
    expect(planCercano).not.toBeNull();
    expect(planLejano).not.toBeNull();
    expect(planLejano!.ganancia).toBeLessThan(planCercano!.ganancia);
  });
});

describe('planSonido · frecuencia por tipo de evento', () => {
  it('nodo_creado usa 523 Hz', () => {
    const evento = crearEvento({ tipo: 'nodo_creado' });
    const posNodo = crearPosNodo([0, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones();
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan?.frecuenciaHz).toBe(523);
  });

  it('arista_creada usa 659 Hz', () => {
    const evento = crearEvento({ tipo: 'arista_creada' });
    const posNodo = crearPosNodo([0, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones();
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan?.frecuenciaHz).toBe(659);
  });

  it('senal usa 392 Hz', () => {
    const evento = crearEvento({ tipo: 'senal' });
    const posNodo = crearPosNodo([0, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones();
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan?.frecuenciaHz).toBe(392);
  });

  it('otros tipos usan 440 Hz', () => {
    const evento = crearEvento({ tipo: 'otro' });
    const posNodo = crearPosNodo([0, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones();
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan?.frecuenciaHz).toBe(440);
  });
});

describe('planSonido · forma', () => {
  it('siempre devuelve forma sine', () => {
    const evento = crearEvento({ tipo: 'nodo_creado' });
    const posNodo = crearPosNodo([0, 0, 0]);
    const camara = crearCamara([0, 0, 0]);
    const opciones = crearOpciones();
    const plan = planSonido(evento, posNodo, camara, opciones);
    expect(plan?.forma).toBe('sine');
  });
});

describe('limitarRafaga', () => {
  it('no devuelve más de maxPorSegundo planes', () => {
    const planes: PlanSonido[] = Array.from({ length: 15 }, (_, i) => ({
      frecuenciaHz: 440,
      ganancia: 1 - i * 0.05,
      paneo: 0,
      duracionMs: 100,
      forma: 'sine' as const,
    }));
    const limitados = limitarRafaga(planes, 8);
    expect(limitados.length).toBeLessThanOrEqual(8);
  });

  it('conserva los planes de mayor ganancia', () => {
    const planes: PlanSonido[] = [
      { frecuenciaHz: 440, ganancia: 0.1, paneo: 0, duracionMs: 100, forma: 'sine' },
      { frecuenciaHz: 440, ganancia: 0.9, paneo: 0, duracionMs: 100, forma: 'sine' },
      { frecuenciaHz: 440, ganancia: 0.5, paneo: 0, duracionMs: 100, forma: 'sine' },
    ];
    const limitados = limitarRafaga(planes, 2);
    expect(limitados.length).toBe(2);
    expect(limitados[0].ganancia).toBe(0.9);
    expect(limitados[1].ganancia).toBe(0.5);
  });
});

describe('reproducirPlan', () => {
  it('llama a createOscillator una vez con ctx simulado', () => {
    const ctx = crearCtxFalso();
    const plan: PlanSonido = {
      frecuenciaHz: 440,
      ganancia: 0.5,
      paneo: 0,
      duracionMs: 100,
      forma: 'sine',
    };
    reproducirPlan(ctx, plan);
    expect(ctx.createOscillator).toHaveBeenCalledTimes(1);
  });
});