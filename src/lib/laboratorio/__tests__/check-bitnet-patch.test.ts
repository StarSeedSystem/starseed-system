import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import { verificarPatchReLU2 } from '@/lib/laboratorio/check-bitnet-patch';

vi.mock('fs', () => ({
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
}));

const mockExists = vi.spyOn(fs, 'existsSync');
const mockReadFile = vi.spyOn(fs, 'readFileSync');

describe('verificarPatchReLU2', () => {
  it('devuelve aplicado=false con perplejidad 5.38 si el archivo no existe', () => {
    mockExists.mockReturnValue(false);
    const resultado = verificarPatchReLU2('/fake/path');
    expect(resultado.aplicado).toBe(false);
    expect(resultado.perplejidad).toBe(5.38);
    expect(resultado.notas[0]).toContain('Archivo no encontrado');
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
    const resultado = verificarPatchReLU2('/fake/path');
    expect(resultado.aplicado).toBe(true);
    expect(resultado.perplejidad).toBe(5.38);
    expect(resultado.notas).toContain('Parche ReLU² aplicado correctamente');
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
    const resultado = verificarPatchReLU2('/fake/path');
    expect(resultado.aplicado).toBe(false);
    expect(resultado.perplejidad).toBe(40.9);
    expect(resultado.notas[0]).toContain('Se detectó SiLU en el código');
    expect(resultado.notas[1]).toContain('perplejidad 40.9 vs 5.38');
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
    const resultado = verificarPatchReLU2('/fake/path');
    expect(resultado.aplicado).toBe(false);
    expect(resultado.perplejidad).toBe(40.9);
    expect(resultado.notas[0]).toContain('No se encontró patrón ReLU² ni SiLU');
  });

  it('detecta relu_sqr en mayúsculas', () => {
    mockExists.mockReturnValue(true);
    mockReadFile.mockReturnValue(`
      FusedAct kernel; kernel.type = RELU_SQR;
    `);
    const resultado = verificarPatchReLU2('/fake/path');
    expect(resultado.aplicado).toBe(true);
    expect(resultado.perplejidad).toBe(5.38);
  });

  it('detecta relu_sqr con guión bajo', () => {
    mockExists.mockReturnValue(true);
    mockReadFile.mockReturnValue(`
      hidden_act: relu_sqr
    `);
    const resultado = verificarPatchReLU2('/fake/path');
    expect(resultado.aplicado).toBe(true);
    expect(resultado.perplejidad).toBe(5.38);
  });
});