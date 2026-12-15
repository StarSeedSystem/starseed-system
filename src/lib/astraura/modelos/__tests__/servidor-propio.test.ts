import { describe, it, expect } from 'vitest';
import { modelosDeServidorPropio, elegirModeloPropio } from '../servidor-propio';

describe('servidor-propio', () => {
  it('debe devolver descriptores válidos para una baseUrl http', () => {
    const destino = { via: 'local', neuronaId: 'n1', baseUrl: 'http://localhost:4480', motivo: 'test' } as any;
    const result = modelosDeServidorPropio(destino, ['m1']);
    expect(result).toEqual([{
      id: 'servidor-propio/m1',
      nombre: 'm1',
      baseUrl: 'http://localhost:4480',
      neuronaId: 'n1',
      via: 'local',
      motivo: 'test',
      local: true
    }]);
  });

  it('debe descartar ids duplicados', () => {
    const destino = { via: 'local', neuronaId: 'n1', baseUrl: 'http://localhost:4480', motivo: 'test' } as any;
    const result = modelosDeServidorPropio(destino, ['m1', 'm1']);
    expect(result.length).toBe(1);
  });

  it('debe seleccionar el modelo preferido si existe', () => {
    const modelos = [
      { id: 'servidor-propio/m1' } as ModeloServidor,
      { id: 'servidor-propio/m2' } as ModeloServidor
    ];
    expect(elegirModeloPropio(modelos, 'servidor-propio/m2')?.id).toBe('servidor-propio/m2');
  });

  it('debe devolver el primer modelo si el preferido no existe', () => {
    const modelos = [
      { id: 'servidor-propio/m1' } as ModeloServidor,
      { id: 'servidor-propio/m2' } as ModeloServidor
    ];
    expect(elegirModeloPropio(modelos, 'servidor-propio/m3')?.id).toBe('servidor-propio/m1');
  });
});
