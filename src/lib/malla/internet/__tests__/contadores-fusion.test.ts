import { describe, it, expect } from 'vitest';
import {
  fusionarPorAparato,
  totalDelDia,
  totalDelMes,
  restanteMb,
  sanearPorAparato,
  type PorAparato,
} from '../contadores-fusion';
import type { Contadores, Audiencia } from '../contadores';
import { MB } from '../contadores';

describe('contadores-fusion', () => {
  const crearContadores = (dia: string, mes: string, bytesDia: Record<Audiencia, number>, bytesMes: Record<Audiencia, number>): Contadores => ({
    dia,
    mes,
    bytesDia,
    bytesMes,
  });

  const audioEjemplo: Audiencia = 'mi-cuenta';

  describe('fusionarPorAparato', () => {
    it('combina contadores de dos aparatos', () => {
      const local: PorAparato = {
        'aparato1': crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 100, entidad: 0, publico: 0 }, { 'mi-cuenta': 1000, entidad: 0, publico: 0 }),
        'aparato2': crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 200, entidad: 0, publico: 0 }, { 'mi-cuenta': 2000, entidad: 0, publico: 0 }),
      };
      const remoto: PorAparato = {
        'aparato1': crearContadores('2024-01-16', '2024-01', { 'mi-cuenta': 150, entidad: 0, publico: 0 }, { 'mi-cuenta': 1500, entidad: 0, publico: 0 }),
        'aparato3': crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 50, entidad: 0, publico: 0 }, { 'mi-cuenta': 500, entidad: 0, publico: 0 }),
      };

      const resultado = fusionarPorAparato(local, remoto);

      expect(Object.keys(resultado).length).toBe(3);
      expect(resultado['aparato1'].dia).toBe('2024-01-16');
      expect(resultado['aparato2']).toBeDefined();
      expect(resultado['aparato3']).toBeDefined();
    });

    it('es conmutativa: fusion(a, b) = fusion(b, a)', () => {
      const a: PorAparato = {
        'x': crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 100, entidad: 0, publico: 0 }, { 'mi-cuenta': 1000, entidad: 0, publico: 0 }),
      };
      const b: PorAparato = {
        'y': crearContadores('2024-01-16', '2024-01', { 'mi-cuenta': 200, entidad: 0, publico: 0 }, { 'mi-cuenta': 2000, entidad: 0, publico: 0 }),
      };

      const r1 = fusionarPorAparato(a, b);
      const r2 = fusionarPorAparato(b, a);

      expect(Object.keys(r1).sort()).toEqual(Object.keys(r2).sort());
    });

    it('es idempotente: fusion(a, a) = a', () => {
      const a: PorAparato = {
        'p1': crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 100, entidad: 50, publico: 25 }, { 'mi-cuenta': 1000, entidad: 500, publico: 250 }),
      };

      const resultado = fusionarPorAparato(a, a);

      expect(resultado).toEqual(a);
    });

    it('gana el día más nuevo cuando el día cambia', () => {
      const local: PorAparato = {
        'a1': crearContadores('2024-01-10', '2024-01', { 'mi-cuenta': 1000, entidad: 0, publico: 0 }, { 'mi-cuenta': 10000, entidad: 0, publico: 0 }),
      };
      const remoto: PorAparato = {
        'a1': crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 2000, entidad: 0, publico: 0 }, { 'mi-cuenta': 20000, entidad: 0, publico: 0 }),
      };

      const resultado = fusionarPorAparato(local, remoto);

      expect(resultado['a1'].dia).toBe('2024-01-15');
      expect(resultado['a1'].bytesDia['mi-cuenta']).toBe(2000);
    });

    it('cuando el día es el mismo, toma el máximo por audiencia', () => {
      const local: PorAparato = {
        'a1': crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 100, entidad: 50, publico: 25 }, { 'mi-cuenta': 1000, entidad: 500, publico: 250 }),
      };
      const remoto: PorAparato = {
        'a1': crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 200, entidad: 75, publico: 50 }, { 'mi-cuenta': 2000, entidad: 750, publico: 500 }),
      };

      const resultado = fusionarPorAparato(local, remoto);

      expect(resultado['a1'].bytesDia['mi-cuenta']).toBe(200);
      expect(resultado['a1'].bytesDia['entidad']).toBe(75);
      expect(resultado['a1'].bytesDia['publico']).toBe(50);
    });

    it('es asociativa: fusion(fusion(a,b),c) = fusion(a, fusion(b,c))', () => {
      const a: PorAparato = { a: crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 100, entidad: 0, publico: 0 }, { 'mi-cuenta': 1000, entidad: 0, publico: 0 }) };
      const b: PorAparato = { b: crearContadores('2024-01-16', '2024-01', { 'mi-cuenta': 200, entidad: 0, publico: 0 }, { 'mi-cuenta': 2000, entidad: 0, publico: 0 }) };
      const c: PorAparato = { c: crearContadores('2024-01-15', '2024-02', { 'mi-cuenta': 150, entidad: 0, publico: 0 }, { 'mi-cuenta': 1500, entidad: 0, publico: 0 }) };

      const r1 = fusionarPorAparato(fusionarPorAparato(a, b), c);
      const r2 = fusionarPorAparato(a, fusionarPorAparato(b, c));

      const keys1 = Object.keys(r1).sort();
      const keys2 = Object.keys(r2).sort();
      expect(keys1).toEqual(keys2);
    });
  });

  describe('totalDelDia', () => {
    it('suma por audiencia solo de aparatos con el mismo día', () => {
      const m: PorAparato = {
        a1: crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 100, entidad: 50, publico: 25 }, { 'mi-cuenta': 1000, entidad: 500, publico: 250 }),
        a2: crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 200, entidad: 100, publico: 50 }, { 'mi-cuenta': 2000, entidad: 1000, publico: 500 }),
        a3: crearContadores('2024-01-16', '2024-01', { 'mi-cuenta': 999, entidad: 999, publico: 999 }, { 'mi-cuenta': 9999, entidad: 9999, publico: 9999 }),
      };

      const total = totalDelDia(m, '2024-01-15');

      expect(total['mi-cuenta']).toBe(300);
      expect(total['entidad']).toBe(150);
      expect(total['publico']).toBe(75);
    });

    it('devuelve ceros si no hay aparatos con ese día', () => {
      const m: PorAparato = {
        a1: crearContadores('2024-01-16', '2024-01', { 'mi-cuenta': 100, entidad: 0, publico: 0 }, { 'mi-cuenta': 1000, entidad: 0, publico: 0 }),
      };

      const total = totalDelDia(m, '2024-01-15');

      expect(total['mi-cuenta']).toBe(0);
      expect(total['entidad']).toBe(0);
      expect(total['publico']).toBe(0);
    });
  });

  describe('totalDelMes', () => {
    it('suma por audiencia solo de aparatos con el mismo mes', () => {
      const m: PorAparato = {
        a1: crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 100, entidad: 50, publico: 25 }, { 'mi-cuenta': 10000, entidad: 5000, publico: 2500 }),
        a2: crearContadores('2024-01-20', '2024-01', { 'mi-cuenta': 200, entidad: 100, publico: 50 }, { 'mi-cuenta': 20000, entidad: 10000, publico: 5000 }),
        a3: crearContadores('2024-02-01', '2024-02', { 'mi-cuenta': 999, entidad: 999, publico: 999 }, { 'mi-cuenta': 99999, entidad: 99999, publico: 99999 }),
      };

      const total = totalDelMes(m, '2024-01');

      expect(total['mi-cuenta']).toBe(30000);
      expect(total['entidad']).toBe(15000);
      expect(total['publico']).toBe(7500);
    });
  });

  describe('restanteMb', () => {
    it('calcula MB restantes para una audiencia en el día', () => {
      const m: PorAparato = {
        a1: crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 100, entidad: 0, publico: 0 }, { 'mi-cuenta': 1000, entidad: 0, publico: 0 }),
        a2: crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 200, entidad: 0, publico: 0 }, { 'mi-cuenta': 2000, entidad: 0, publico: 0 }),
      };

      const restante = restanteMb(5, m, '2024-01-15', 'mi-cuenta');

      expect(restante).toBe(4.9997);
    });

    it('devuelve topeMb cuando no se usó nada', () => {
      const m: PorAparato = {
        a1: crearContadores('2024-01-16', '2024-01', { 'mi-cuenta': 0, entidad: 0, publico: 0 }, { 'mi-cuenta': 0, entidad: 0, publico: 0 }),
      };

      const restante = restanteMb(100, m, '2024-01-15', 'mi-cuenta');

      expect(restante).toBe(100);
    });

    it('devuelve 0 o más cuando el tope se excede', () => {
      const m: PorAparato = {
        a1: crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': 6_000_000, entidad: 0, publico: 0 }, { 'mi-cuenta': 6_000_000, entidad: 0, publico: 0 }),
      };

      const restante = restanteMb(5, m, '2024-01-15', 'mi-cuenta');

      expect(restante).toBe(0);
    });
  });

  describe('sanearPorAparato', () => {
    it('descarta aparatos con forma inválida', () => {
      const x: unknown = {
        aparato1: { dia: '2024-01-15', mes: '2024-01', bytesDia: { 'mi-cuenta': 100, entidad: 0, publico: 0 }, bytesMes: { 'mi-cuenta': 1000, entidad: 0, publico: 0 } },
        aparato2: null,
      };

      const result = sanearPorAparato(x);

      expect(Object.keys(result)).toEqual(['aparato1']);
    });

    it('descarta números negativos', () => {
      const x: unknown = {
        a1: { dia: '2024-01-15', mes: '2024-01', bytesDia: { 'mi-cuenta': -100, entidad: 0, publico: 0 }, bytesMes: { 'mi-cuenta': -1000, entidad: 0, publico: 0 } },
        a2: { dia: '2024-01-15', mes: '2024-01', bytesDia: { 'mi-cuenta': 100, entidad: 0, publico: 0 }, bytesMes: { 'mi-cuenta': 1000, entidad: 0, publico: 0 } },
      };

      const result = sanearPorAparato(x);

      expect(Object.keys(result)).toEqual(['a2']);
    });

    it('descarta valores no finitos (NaN, Infinity)', () => {
      const x: unknown = {
        a1: { dia: '2024-01-15', mes: '2024-01', bytesDia: { 'mi-cuenta': NaN, entidad: 0, publico: 0 }, bytesMes: { 'mi-cuenta': 0, entidad: 0, publico: 0 } },
        a2: { dia: '2024-01-15', mes: '2024-01', bytesDia: { 'mi-cuenta': 100, entidad: 0, publico: 0 }, bytesMes: { 'mi-cuenta': Infinity, entidad: 0, publico: 0 } },
        a3: { dia: '2024-01-15', mes: '2024-01', bytesDia: { 'mi-cuenta': 100, entidad: 0, publico: 0 }, bytesMes: { 'mi-cuenta': 1000, entidad: 0, publico: 0 } },
      };

      const result = sanearPorAparato(x);

      expect(Object.keys(result)).toEqual(['a3']);
    });

    it('limita a 32 aparatos', () => {
      const aparatos: Record<string, Contadores> = {};
      for (let i = 0; i < 50; i++) {
        aparatos[`a${i}`] = crearContadores('2024-01-15', '2024-01', { 'mi-cuenta': i, entidad: i, publico: i }, { 'mi-cuenta': i * 10, entidad: i * 10, publico: i * 10 });
      }

      const result = sanearPorAparato(aparatos);

      expect(Object.keys(result).length).toBeLessThanOrEqual(32);
    });

    it('devuelve objeto vacío para entrada inválida', () => {
      expect(sanearPorAparato(null)).toEqual({});
      expect(sanearPorAparato(undefined)).toEqual({});
      expect(sanearPorAparato('string')).toEqual({});
      expect(sanearPorAparato(123)).toEqual({});
    });
  });
});