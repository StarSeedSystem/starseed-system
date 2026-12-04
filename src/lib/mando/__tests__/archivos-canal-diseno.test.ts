import { describe, it, expect } from 'vitest';
import {
  AdjuntoCanalDiseno,
  normalizarAdjuntosDiseno,
  agruparAdjuntosPorFormato,
  etiquetaFormatoDiseno,
} from '../archivos-canal-diseno';

describe('archivos-canal-diseno', () => {
  describe('normalizarAdjuntosDiseno', () => {
    it('debería normalizar adjuntos con formato válido', () => {
      const raw = [
        {
          nombre: 'diseño.svg',
          formato: 'vector-svg',
          tamano: 1024,
          ruta_capa: '/diseños',
          url_visor: '/visualizar?ruta=/diseños',
          url_drive: 'https://drive.google.com/file/d/123',
        },
      ];
      const resultado = normalizarAdjuntosDiseno(raw);
      expect(resultado).toEqual([
        {
          nombre: 'diseño.svg',
          formato: 'vector-svg',
          tamano: 1024,
          ruta_capa: '/diseños',
          url_biblioteca: '/library?tab=personal&capa=produccion-starseed&ruta=%2Fdise%C3%B1os',
          url_visor: '/visualizar?ruta=/diseños',
          url_drive: 'https://drive.google.com/file/d/123',
        },
      ]);
    });

    it('debería manejar adjuntos sin formato', () => {
      const raw = [
        {
          nombre: 'archivo.txt',
          tamano: 512,
          ruta_capa: '/documentos',
        },
      ];
      const resultado = normalizarAdjuntosDiseno(raw);
      expect(resultado[0].formato).toBe('archivo');
    });
  });

  describe('agruparAdjuntosPorFormato', () => {
    it('debería agrupar adjuntos por formato', () => {
      const lista: AdjuntoCanalDiseno[] = [
        {
          nombre: 'diseño.svg',
          formato: 'vector-svg',
          tamano: 1024,
          ruta_capa: '/diseños',
          url_biblioteca: '/library?tab=personal&capa=produccion-starseed&ruta=%2Fdiseños',
          url_visor: '/visualizar?ruta=%2Fdiseños',
          url_drive: 'https://drive.google.com/file/d/123',
        },
        {
          nombre: 'imagen.jpg',
          formato: 'imagen',
          tamano: 2048,
          ruta_capa: '/imágenes',
          url_biblioteca: '/library?tab=personal&capa=produccion-starseed&ruta=%2Fimágenes',
          url_visor: '/visualizar?ruta=%2Fimágenes',
          url_drive: 'https://drive.google.com/file/d/456',
        },
      ];
      const resultado = agruparAdjuntosPorFormato(lista);
      expect(resultado).toEqual({
        'vector-svg': [lista[0]],
        'imagen': [lista[1]],
      });
    });
  });

  describe('etiquetaFormatoDiseno', () => {
    it('debería devolver la etiqueta correcta para cada formato', () => {
      expect(etiquetaFormatoDiseno('vector-svg')).toBe('Vector SVG');
      expect(etiquetaFormatoDiseno('imagen')).toBe('Imagen');
      expect(etiquetaFormatoDiseno('video')).toBe('Vídeo');
      expect(etiquetaFormatoDiseno('audio')).toBe('Audio');
      expect(etiquetaFormatoDiseno('timeline')).toBe('Línea de tiempo');
      expect(etiquetaFormatoDiseno('blender-3d')).toBe('Modelo 3D (Blender)');
      expect(etiquetaFormatoDiseno('lut')).toBe('LUT de color');
      expect(etiquetaFormatoDiseno('hyperframes-html')).toBe('Animación HTML (HyperFrames)');
      expect(etiquetaFormatoDiseno('json')).toBe('Archivo JSON');
      expect(etiquetaFormatoDiseno('markdown')).toBe('Documento Markdown');
      expect(etiquetaFormatoDiseno('csv')).toBe('Tabla CSV');
      expect(etiquetaFormatoDiseno('archivo')).toBe('Archivo genérico');
    });

    it('debería devolver "Formato desconocido" para formatos no reconocidos', () => {
      expect(etiquetaFormatoDiseno('formato-no-existente' as any)).toBe('Formato desconocido');
    });
  });
});
