// Pruebas puras de reparto-bonsai: funciones exportadas, sin vi.mock, sin routes
import { describe, it, expect } from 'vitest';
import {
  calcularRepartoBonsai,
  TAMANOS_BONSAI,
  CodigoError,
  ÉxitoReparto,
  ErrorReparto,
  ResultadoReparto,
  TipoAparato,
} from './reparto-bonsai';

describe('Reparto Bonsai · capacidad-1002', () => {
  // Fronteras exactas de la tabla de reparto

  describe('casos de éxito', () => {
    it('servidor con ≥10 GB libres sugiere Ternary Bonsai 2.5 27B', () => {
      const resultado = calcularRepartoBonsai(32, 10, 'servidor') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Ternary Bonsai 2.5 27B');
      expect(resultado.tamanoGb).toBe(27);
      expect(resultado.sugiereBonsai27B).toBe(true);
    });

    it('servidor con más de 10 GB libres', () => {
      const resultado = calcularRepartoBonsai(64, 16, 'servidor') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Ternary Bonsai 2.5 27B');
      expect(resultado.sugiereBonsai27B).toBe(true);
    });

    it('computadora con 4–10 GB libres sugiere Ternary Bonsai 2 9B', () => {
      const resultado = calcularRepartoBonsai(16, 5, 'computadora') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Ternary Bonsai 2 9B');
      expect(resultado.tamanoGb).toBe(9);
      expect(resultado.sugiereBonsai27B).toBe(false);
    });

    it('computadora en frontera de 4 GB', () => {
      const resultado = calcularRepartoBonsai(8, 4, 'computadora') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Ternary Bonsai 2 9B');
      expect(resultado.tamanoGb).toBe(9);
    });

    it('computadora con justo 10 GB (frontera servidor)', () => {
      const resultado = calcularRepartoBonsai(16, 10, 'computadora') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Ternary Bonsai 2.5 27B');
      expect(resultado.sugiereBonsai27B).toBe(true);
    });

    it('teléfono con 1–4 GB libres sugiere Bonsai 2 2B', () => {
      const resultado = calcularRepartoBonsai(8, 2, 'telefono') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Bonsai 2 2B');
      expect(resultado.tamanoGb).toBe(2);
      expect(resultado.sugiereBonsai27B).toBe(false);
    });

    it('teléfono en frontera de 1 GB', () => {
      const resultado = calcularRepartoBonsai(4, 1, 'telefono') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Bonsai 2 2B');
    });

    it('tableta con 3 GB libres', () => {
      const resultado = calcularRepartoBonsai(8, 3, 'tableta') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Bonsai 2 2B');
      expect(resultado.tamanoGb).toBe(2);
    });

    it('web/PWA con <1 GB sugiere Bonsai 1.7B ONNX', () => {
      const resultado = calcularRepartoBonsai(4, 0.5, 'web') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Bonsai 1.7B ONNX');
      expect(resultado.tamanoGb).toBe(1.7);
      expect(resultado.sugiereBonsai27B).toBe(false);
    });

    it('web/PWA con 0 GB libres sugiere Bonsai 1.7B ONNX', () => {
      const resultado = calcularRepartoBonsai(4, 0, 'web') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Bonsai 1.7B ONNX');
      expect(resultado.tamanoGb).toBe(1.7);
    });

    it('tableta con 0 GB', () => {
      const resultado = calcularRepartoBonsai(8, 0, 'tableta') as ÉxitoReparto;
      expect(resultado.modeloPredeterminado).toBe('Bonsai 1.7B ONNX');
      expect(resultado.tamanoGb).toBe(1.7);
    });
  });

  // Casos de error tipados

  describe('casos de error', () => {
    it('RAM libre negativa devuelve error tipado', () => {
      const resultado = calcularRepartoBonsai(16, -1, 'servidor');
      expect(resultado).toEqual<
        | ErrorReparto
        | {
            éxito: false;
            codigo: 'RAM_NEGATIVA';
            mensaje: 'La RAM libre no puede ser negativa';
          }
      >;
      expect((resultado as ErrorReparto).codigo).toBe('RAM_NEGATIVA');
      expect((resultado as ErrorReparto).mensaje).toBe('La RAM libre no puede ser negativa');
    });

    it('RAM libre negativa con tipo computadora', () => {
      const resultado = calcularRepartoBonsai(8, -0.5, 'computadora');
      expect((resultado as ErrorReparto).codigo).toBe('RAM_NEGATIVA');
      expect((resultado as ErrorReparto).mensaje).toContain('negativa');
    });

    it('tipo de aparato desconocido devuelve error tipado', () => {
      const resultado = calcularRepartoBonsai(16, 5, 'nevera' as unknown as string);
      expect((resultado as ErrorReparto).codigo).toBe('TIPO_DESCONOCIDO');
      expect((resultado as ErrorReparto).mensaje).toBe('Tipo de aparato desconocido: nevera');
      expect((resultado as ErrorReparto).tipoAparato).toBe('nevera');
    });

    it('tipo vacío devuelve error tipado', () => {
      const resultado = calcularRepartoBonsai(16, 5, '' as unknown as string);
      expect((resultado as ErrorReparto).codigo).toBe('TIPO_DESCONOCIDO');
      expect((resultado as ErrorReparto).mensaje).toContain('desconocido');
    });
  });

  // Tabla de tamaños exportada

  describe('Tabla de tamaños TAMANOS_BONSAI', () => {
    it('debe exportar los 4 rangos de la tabla', () => {
      const claves = Object.keys(TAMANOS_BONSAI) as (keyof typeof TAMANOS_BONSAI)[];
      expect(claves).toHaveLength(4);
      expect(claves).toContain('servidor');
      expect(claves).toContain('computadora');
      expect(claves).toContain('telefonTableta');
      expect(claves).toContain('webPwa');
    });

    it('rango servidor tiene minRamLibreGb: 10', () => {
      expect(TAMANOS_BONSAI.servidor.minRamLibreGb).toBe(10);
    });

    it('rango computadora tiene minRamLibreGb: 4 y maxRamLibreGb: 10', () => {
      expect(TAMANOS_BONSAI.computadora.minRamLibreGb).toBe(4);
      expect(TAMANOS_BONSAI.computadora.maxRamLibreGb).toBe(10);
    });

    it('rango telefonTableta tiene minRamLibreGb: 1 y maxRamLibreGb: 4', () => {
      expect(TAMANOS_BONSAI.telefonTableta.minRamLibreGb).toBe(1);
      expect(TAMANOS_BONSAI.telefonTableta.maxRamLibreGb).toBe(4);
    });

    it('rango webPwa tiene maxRamLibreGb: 1', () => {
      expect(TAMANOS_BONSAI.webPwa.maxRamLibreGb).toBe(1);
    });

    it('modelos y tamaños son correctos', () => {
      expect(TAMANOS_BONSAI.servidor.modelo).toBe('Ternary Bonsai 2.5 27B');
      expect(TAMANOS_BONSAI.servidor.tamanoGb).toBe(27);
      expect(TAMANOS_BONSAI.computadora.modelo).toBe('Ternary Bonsai 2 9B');
      expect(TAMANOS_BONSAI.computadora.tamanoGb).toBe(9);
      expect(TAMANOS_BONSAI.telefonTableta.modelo).toBe('Bonsai 2 2B');
      expect(TAMANOS_BONSAI.telefonTableta.tamanoGb).toBe(2);
      expect(TAMANOS_BONSAI.webPwa.modelo).toBe('Bonsai 1.7B ONNX');
      expect(TAMANOS_BONSAI.webPwa.tamanoGb).toBe(1.7);
    });
  });
});