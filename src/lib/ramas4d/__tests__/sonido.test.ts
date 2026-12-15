import { describe, it, expect, vi } from 'vitest';
import { planSonido, limitarRafaga, reproducirPlan, type PlanSonido, type OpcionesSonido } from '../sonido';
import { type Evento } from '../modelo';

describe('planSonido', () => {
  const eventoBase: Evento = {
    t: Date.now(),
    tipo: 'nodo_creado',
    objetivo_id: 'nodo-1',
    es_arista: false,
    alcance: 'privado',
  };

  const posicionNodo = { x: 0, y: 0, z: 0 };
  const camara = { x: 0, y: 0, z: 10 };

  it('devuelve null cuando activo es false', () => {
    const opciones: OpcionesSonido = { activo: false, volumen: 0.5 };
    const resultado = planSonido(eventoBase, posicionNodo, camara, opciones);
    expect(resultado).toBeNull();
  });

  it('devuelve null cuando volumen es 0', () => {
    const opciones: OpcionesSonido = { activo: true, volumen: 0 };
    const resultado = planSonido(eventoBase, posicionNodo, camara, opciones);
    expect(resultado).toBeNull();
  });

  it('devuelve null para alcance privado ajeno cuando esPropio es false', () => {
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: false };
    const resultado = planSonido(eventoBase, posicionNodo, camara, opciones);
    expect(resultado).toBeNull();
  });

  it('devuelve null para alcance privado cuando movimientoReducido es true e igual esPropio false', () => {
    const opciones: OpcionesSonido = { 
      activo: true, 
      volumen: 0.5, 
      movimientoReducido: true,
      esPropio: false,
    };
    const resultado = planSonido(eventoBase, posicionNodo, camara, opciones);
    expect(resultado).toBeNull();
  });

  it('devuelve null para evento privado propio con movimientoReducido true', () => {
    const opciones: OpcionesSonido = { 
      activo: true, 
      volumen: 0.5, 
      movimientoReducido: true,
      esPropio: true,
    };
    const resultado = planSonido(eventoBase, posicionNodo, camara, opciones);
    expect(resultado).toBeNull();
  });

  it('asigna frecuencia 523 Hz para nodo_creado', () => {
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };
    const resultado = planSonido(eventoBase, posicionNodo, camara, opciones);
    expect(resultado?.frecuenciaHz).toBe(523);
  });

  it('asigna frecuencia 659 Hz para arista_creada', () => {
    const evento: Evento = { ...eventoBase, tipo: 'arista_creada' };
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };
    const resultado = planSonido(evento, posicionNodo, camara, opciones);
    expect(resultado?.frecuenciaHz).toBe(659);
  });

  it('asigna frecuencia 392 Hz para senal', () => {
    const evento: Evento = { ...eventoBase, tipo: 'senal' };
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };
    const resultado = planSonido(evento, posicionNodo, camara, opciones);
    expect(resultado?.frecuenciaHz).toBe(392);
  });

  it('asigna frecuencia 440 Hz para tipos desconocidos', () => {
    const evento: Evento = { ...eventoBase, tipo: 'tipo_desconocido' };
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };
    const resultado = planSonido(evento, posicionNodo, camara, opciones);
    expect(resultado?.frecuenciaHz).toBe(440);
  });

  it('paneo -1 para un nodo muy a la izquierda de la camara', () => {
    const nodoIzquierda = { x: -100, y: 0, z: 0 };
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };
    const resultado = planSonido(eventoBase, nodoIzquierda, camara, opciones);
    expect(resultado?.paneo).toBeCloseTo(-1, 1);
  });

  it('paneo +1 para un nodo muy a la derecha de la camara', () => {
    const nodoDerecha = { x: 100, y: 0, z: 0 };
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };
    const resultado = planSonido(eventoBase, nodoDerecha, camara, opciones);
    expect(resultado?.paneo).toBeCloseTo(1, 1);
  });

  it('ganancia menor a mayor distancia', () => {
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };

    const resultadoCerca = planSonido(eventoBase, { x: 0, y: 0, z: 0 }, camara, opciones);
    const resultadoLejos = planSonido(eventoBase, { x: 0, y: 0, z: 100 }, camara, opciones);

    expect(resultadoCerca?.ganancia).toBeGreaterThan(resultadoLejos?.ganancia ?? 0);
  });

  it('ganancia se multiplica por el volumen', () => {
    const opcionesAlto: OpcionesSonido = { activo: true, volumen: 1.0, esPropio: true };
    const opcionesBajo: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };

    const resultadoAlto = planSonido(eventoBase, posicionNodo, camara, opcionesAlto);
    const resultadoBajo = planSonido(eventoBase, posicionNodo, camara, opcionesBajo);

    expect(resultadoAlto?.ganancia).toBe(resultadoBajo?.ganancia ? resultadoBajo.ganancia * 2 : expect.any(Number));
  });

  it('forma es sine', () => {
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };
    const resultado = planSonido(eventoBase, posicionNodo, camara, opciones);
    expect(resultado?.forma).toBe('sine');
  });

  it('duracion es 500ms', () => {
    const opciones: OpcionesSonido = { activo: true, volumen: 0.5, esPropio: true };
    const resultado = planSonido(eventoBase, posicionNodo, camara, opciones);
    expect(resultado?.duracionMs).toBe(500);
  });
});

describe('limitarRafaga', () => {
  it('no modifica la lista si tiene 8 o menos elementos', () => {
    const planes: PlanSonido[] = Array(8).fill({
      frecuenciaHz: 440,
      ganancia: 0.5,
      paneo: 0,
      duracionMs: 500,
      forma: 'sine',
    });

    const resultado = limitarRafaga(planes);
    expect(resultado.length).toBe(8);
  });

  it('devuelve maximo 8 elementos para listas largas', () => {
    const planes: PlanSonido[] = Array(15).fill({
      frecuenciaHz: 440,
      ganancia: 0.5,
      paneo: 0,
      duracionMs: 500,
      forma: 'sine',
    });

    const resultado = limitarRafaga(planes);
    expect(resultado.length).toBe(8);
  });

  it('conserva los de mayor ganancia', () => {
    const planes: PlanSonido[] = [
      { frecuenciaHz: 440, ganancia: 0.1, paneo: 0, duracionMs: 500, forma: 'sine' },
      { frecuenciaHz: 440, ganancia: 0.9, paneo: 0, duracionMs: 500, forma: 'sine' },
      { frecuenciaHz: 440, ganancia: 0.5, paneo: 0, duracionMs: 500, forma: 'sine' },
      { frecuenciaHz: 440, ganancia: 0.2, paneo: 0, duracionMs: 500, forma: 'sine' },
    ];

    const resultado = limitarRafaga(planes, 2);
    expect(resultado.length).toBe(2);
    expect(resultado[0].ganancia).toBe(0.9);
    expect(resultado[1].ganancia).toBe(0.5);
  });

  it('usa maxPorSegundo=8 por defecto', () => {
    const planes: PlanSonido[] = Array(10).fill({
      frecuenciaHz: 440,
      ganancia: 0.5,
      paneo: 0,
      duracionMs: 500,
      forma: 'sine',
    });

    const resultado = limitarRafaga(planes);
    expect(resultado.length).toBe(8);
  });
});

describe('reproducirPlan', () => {
  it('llama a createOscillator una vez con un ctx simulado', () => {
    const plan: PlanSonido = {
      frecuenciaHz: 440,
      ganancia: 0.5,
      paneo: 0,
      duracionMs: 500,
      forma: 'sine',
    };

    const oscFns = { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), type: 'sine', frequency: { setValueAtTime: vi.fn() } };
    const gainFns = { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
    const pannerFns = { pan: { setValueAtTime: vi.fn() }, connect: vi.fn() };

    const mockCtx = {
      createOscillator: vi.fn().mockReturnValue(oscFns),
      createGain: vi.fn().mockReturnValue(gainFns),
      createStereoPanner: vi.fn().mockReturnValue(pannerFns),
      currentTime: 0.5,
      destination: {},
    };

    reproducirPlan(mockCtx, plan);

    expect(mockCtx.createOscillator).toHaveBeenCalledTimes(1);
    expect(mockCtx.createGain).toHaveBeenCalledTimes(1);
    expect(mockCtx.createStereoPanner).toHaveBeenCalledTimes(1);
  });

  it('configura el oscilador con la frecuencia correcta', () => {
    const plan: PlanSonido = {
      frecuenciaHz: 659,
      ganancia: 0.5,
      paneo: 0,
      duracionMs: 500,
      forma: 'sine',
    };

    const oscFns = {
      start: vi.fn(),
      stop: vi.fn(),
      connect: vi.fn(),
      type: 'sine',
      frequency: { setValueAtTime: vi.fn() },
    };
    const gainFns = {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    };
    const pannerFns = { pan: { setValueAtTime: vi.fn() }, connect: vi.fn() };

    const mockCtx = {
      createOscillator: vi.fn().mockReturnValue(oscFns),
      createGain: vi.fn().mockReturnValue(gainFns),
      createStereoPanner: vi.fn().mockReturnValue(pannerFns),
      currentTime: 0,
      destination: {},
    };

    reproducirPlan(mockCtx, plan);

    expect(oscFns.frequency.setValueAtTime).toHaveBeenCalledWith(659, 0);
    expect(oscFns.type).toBe('sine');
  });

  it('configura el paneo correctamente', () => {
    const plan: PlanSonido = {
      frecuenciaHz: 440,
      ganancia: 0.5,
      paneo: -0.5,
      duracionMs: 500,
      forma: 'sine',
    };

    const oscFns = {
      start: vi.fn(),
      stop: vi.fn(),
      connect: vi.fn(),
      type: 'sine',
      frequency: { setValueAtTime: vi.fn() },
    };
    const gainFns = {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    };
    const pannerFns = {
      pan: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
    };

    const mockCtx = {
      createOscillator: vi.fn().mockReturnValue(oscFns),
      createGain: vi.fn().mockReturnValue(gainFns),
      createStereoPanner: vi.fn().mockReturnValue(pannerFns),
      currentTime: 0,
      destination: {},
    };

    reproducirPlan(mockCtx, plan);

    expect(pannerFns.pan.setValueAtTime).toHaveBeenCalledWith(-0.5, 0);
  });
});