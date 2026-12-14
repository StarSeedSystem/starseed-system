import { describe, it, expect, beforeEach, vi } from 'vitest';
import { verificarPatchReLU2 } from '../check-bitnet-patch';

// Mock de fs antes de cada test
beforeEach(() => {
  vi.restoreAllMocks();
});

const mockExists = vi.fn();
const mockReadFile = vi.fn();

describe('verificarPatchReLU2', () => {
  it('devuelve aplicado=false con perplejidad 5.38 si el archivo no existe', () => {
    mockExists.mockReturnValue(false);
    ;(import('../check-bitnet-patch.ts')).then((mod) => {
      const resultado = mod.verificarPatchReLU2('/fake/path');
      expect(resultado.aplicado).toBe(false);
      expect(resultado.perplejidad).toBe(5.38);
      expect(resultado.notas[0]).toContain('Archivo no encontrado');
    });
  });

  it('devuelve aplicado=true con perplejidad 5.38 si hay ReLU² en el código', () => {
    mockExists.mockReturnValue(true);
    mockReadFile.mockReturnValue(`
      // Código de BitNet
      void bitnet_matmul(...) {
        // Uso de relu2
        FusedAct kernel; kernel.type = ACT_RELU_SQR;
        ...
      }
    `);
    ;(import('../check-bitnet-patch.ts')).then((mod) => {
      const resultado = mod.verificarPatchReLU2('/fake/path');
      expect(resultado.aplicado).toBe(true);
      expect(resultado.perplejidad).toBe(5.38);
      expect(resultado.notas).toContain('Parche ReLU² aplicado correctamente');
    });
    mockReadFile.mockReset();
  });

  it('devuelve aplicado=false con perplejidad 40.9 si solo hay SiLU', () => {
    mockExists.mockReturnValue(true);
    mockReadFile.mockReturnValue(`
      // Código de BitNet con SiLU (incorrecto)
      void bitnet_matmul(...) {
        // Uso de SiLU - el parche no está aplicado
        FusedAct kernel; kernel.type = ACT_SILU;
        ...
      }
    `);
    ;(import('../check-bitnet-patch.ts')).then((mod) => {
      const resultado = mod.verificarPatchReLU2('/fake/path');
      expect(resultado.aplicado).toBe(false);
      expect(resultado.perplejidad).toBe(40.9);
      expect(resultado.notas[0]).toContain('Se detectó SiLU en el código');
      expect(resultado.notas[1]).toContain('perplejidad 40.9 vs 5.38');
    });
    mockReadFile.mockReset();
  });

  it('devuelve aplicado=false con perplejidad 40.9 si no hay patrón conocido', () => {
    mockExists.mockReturnValue(true);
    mockReadFile.mockReturnValue(`
      // Código sin patrón ReLU ni SiLU
      void bitnet_matmul(...) {
        // Algunos kernels
        ...
      }
    `);
    ;(import('../check-bitnet-patch.ts')).then((mod) => {
      const resultado = mod.verificarPatchReLU2('/fake/path');
      expect(resultado.aplicado).toBe(false);
      expect(resultado.perplejidad).toBe(40.9);
      expect(resultado.notas[0]).toContain('No se encontró patrón ReLU² ni SiLU');
    });
    mockReadFile.mockReset();
  });

  it('detecta relu_sqr en mayúsculas', () => {
    mockExists.mockReturnValue(true);
    mockReadFile.mockReturnValue(`
      FusedAct kernel; kernel.type = RELU_SQR;
    `);
    ;(import('../check-bitnet-patch.ts')).then((mod) => {
      const resultado = mod.verificarPatchReLU2('/fake/path');
      expect(resultado.aplicado).toBe(true);
      expect(resultado.perplejidad).toBe(5.38);
    });
    mockReadFile.mockReset();
  });

  it('detecta relu_sqr con guión bajo', () => {
    mockExists.mockReturnValue(true);
    mockReadFile.mockReturnValue(`
      hidden_act: relu_sqr
    `);
    ;(import('../check-bitnet-patch.ts')).then((mod) => {
      const resultado = mod.verificarPatchReLU2('/fake/path');
      expect(resultado.aplicado).toBe(true);
      expect(resultado.perplejidad).toBe(5.38);
    });
    mockReadFile.mockReset();
  });
});