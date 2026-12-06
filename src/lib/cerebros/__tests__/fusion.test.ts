import { describe, it, expect } from 'vitest';
import { Brain } from '@/lib/brains/brains';
import {
  ArchivoMemoria,
  PrefsCerebro,
  quitarFrontmatter,
  normalizar,
  seccionesDe,
  planFusion,
  PlanFusion
} from '../fusion';

// Helper to create a mock Brain
const createMockBrain = (id: string, name: string, includesContent?: string, serversContent?: string, configContent?: string, prefsContent?: string): Brain => {
  return {
    id,
    owner: 'test-owner',
    name,
    scope: 'account',
    scope_ref: null,
    description: '',
    config: configContent ? JSON.parse(configContent) : {},
    includes: includesContent ? JSON.parse(includesContent) : {
      vaults: [],
      backends: [],
      personalities: [],
      runtimes: [],
      tokens: [],
      memories: [],
      connections: [],
      bindScope: false,
      permissions: [],
      aiProvider: undefined
    },
    servers: serversContent ? JSON.parse(serversContent) : [],
    created_at: undefined,
    updated_at: undefined
  };
};

// Helper to create an ArchivoMemoria
const createArchivoMemoria = (brainId: string, name: string, content: string, updatedAt?: string): ArchivoMemoria => {
  return {
    brain_id: brainId,
    name: name,
    content: content,
    updated_at: updatedAt ?? new Date().toISOString(),
    meta: null
  };
};

describe('fusion helpers', () => {
  describe('quitarFrontmatter', () => {
    it('should return unchanged text if no frontmatter', () => {
      expect(quitarFrontmatter('# Hello World')).toBe('# Hello World');
    });

    it('should remove frontmatter and following newlines', () => {
      const input = '---\ntype: memory\n---\n\n# Memoria\n\nHechos/estado genéricos.';
      const expected = '# Memoria\n\nHechos/estado genéricos.';
      expect(quitarFrontmatter(input)).toBe(expected);
    });

    it('should handle frontmatter with no trailing newlines', () => {
      const input = '---\ntype: memory\n---\n# Memoria';
      const expected = '# Memoria';
      expect(quitarFrontmatter(input)).toBe(expected);
    });

    it('should return original if frontmatter not closed', () => {
      const input = '---\ntype: memory\n\n# Memoria';
      expect(quitarFrontmatter(input)).toBe(input);
    });
  });

  describe('normalizar', () => {
    it('should normalize text', () => {
      const input = '---\ntype: memory\n---\n\n  #   Memoria  \n\n  Hechos/estado   genéricos.  ';
      const expected = '# Memoria Hechos/estado genéricos.';
      expect(normalizar(input)).toBe(expected);
    });

    it('should trim and collapse spaces', () => {
      expect(normalizar('  a   b  c  ')).toBe('a b c');
    });
  });

  describe('seccionesDe', () => {
    it('should split by ## headings only', () => {
      const input = '# Header\n\nContent before.\n\n## Section 1\nContent 1.\n\n## Section 2\nContent 2.';
      const sections = seccionesDe(input);
      expect(sections).toHaveLength(2);
      expect(sections[0]).toBe('## Section 1\nContent 1.\n');
      expect(sections[1]).toBe('## Section 2\nContent 2.');
    });

    it('should handle text without ## headings', () => {
      const input = '# Header\n\nJust content.';
      expect(seccionesDe(input)).toEqual([]);
    });

    it('should include heading in section', () => {
      const input = '## Section 1\nContent 1.';
      const sections = seccionesDe(input);
      expect(sections[0]).toBe('## Section 1\nContent 1.');
    });
  });

  describe('planFusion', () => {
    const fecha = '2026-10-13';
    const prefs: Record<string, PrefsCerebro> = {};

    it('should handle empty inputs', () => {
      const result = planFusion({
        destino: createMockBrain('destino', 'Destino'),
        origenes: [],
        archivos: [],
        prefs,
        fecha
      });
      expect(result.archivos).toEqual([]);
      expect(result.resumen).toEqual({ archivosNuevos: 0, archivosAnexados: 0, archivosOmitidos: 0, bytes: 0 });
    });

    it('should copy a file when destino lacks it', () => {
      const destino = createMockBrain('destino', 'Destino');
      const origen = createMockBrain('origen', 'Origen');
      const archivo = createArchivoMemoria(origen.id, 'memoria.md', '---\ntype: memory\n---\n\n# Memoria\n\nContenido.');
      const archivos = [archivo];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect(result.archivos.length).toBe(1);
      const filePlan = result.archivos[0];
      expect(filePlan.name).toBe('memoria.md');
      expect(filePlan.accion).toBe('copiar');
      expect(filePlan.contenido).toBe('# Memoria\n\nContenido.');
      expect(filePlan.bytesQueEntran).toBeGreaterThan(0);
      expect(filePlan.desde).toEqual([origen.id]);
      expect(filePlan.idDestino).toBeUndefined();
      expect(result.resumen.archivosNuevos).toBe(1);
      expect(result.resumen.bytes).toBeGreaterThan(0);
    });

    it('should omit file when content is equal after normalization', () => {
      const contenido = '---\ntype: memory\n---\n\n# Memoria\n\nContenido.';
      const destino = createMockBrain('destino', 'Destino');
      const origen = createMockBrain('origen', 'Origen');
      const destinoFile = createArchivoMemoria(destino.id, 'memoria.md', contenido);
      const origenFile = createArchivoMemoria(origen.id, 'memoria.md', contenido);
      const archivos = [destinoFile, origenFile];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect(result.archivos.length).toBe(1);
      const filePlan = result.archivos[0];
      expect(filePlan.accion).toBe('omitir');
      expect(filePlan.bytesQueEntran).toBe(0);
      expect(filePlan.desde).toEqual([]);
      expect(result.resumen.archivosOmitidos).toBe(1);
      expect(result.resumen.bytes).toBe(0);
    });

    it('should append new sections when content differs', () => {
      const destinoContenido = '---\ntype: memory\n---\n\n# Memoria\n\nHechos antiguos.';
      const origenContenido = '---\ntype: memory\n---\n\n# Memoria\n\nHechos antiguos.\n\n## Actualización · 10/1\nNuevo hecho.';
      const destino = createMockBrain('destino', 'Destino');
      const origen = createMockBrain('origen', 'Origen');
      const archivoDestino = createArchivoMemoria(destino.id, 'memoria.md', destinoContenido);
      const archivoOrigen = createArchivoMemoria(origen.id, 'memoria.md', origenContenido);
      const archivos = [archivoDestino, archivoOrigen];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect(result.archivos.length).toBe(1);
      const filePlan = result.archivos[0];
      expect(filePlan.accion).toBe('anexar');
      expect(filePlan.contenido).toContain('# Memoria\n\nHechos antiguos.');
      expect(filePlan.contenido).toContain(`## Fusionado de «Origen» (${origen.id.substring(0, 8)}) · 2026-10-13`);
      expect(filePlan.contenido).toContain('Nuevo hecho.');
      expect(filePlan.bytesQueEntran).toBeGreaterThan(0);
      expect(filePlan.desde).toEqual([origen.id]);
      expect(result.resumen.archivosAnexados).toBe(1);
      expect(result.resumen.bytes).toBeGreaterThan(0);
    });

    it('should not append duplicate sections', () => {
      const destinoContenido = '---\ntype: memory\n---\n\n# Memoria\n\nHechos antiguos.\n\n## Actualización · 10/1\nNuevo hecho.';
      const origenContenido = '---\ntype: memory\n---\n\n# Memoria\n\nHechos antiguos.\n\n## Actualización · 10/1\nNuevo hecho.';
      const destino = createMockBrain('destino', 'Destino');
      const origen = createMockBrain('origen', 'Origen');
      const archivoDestino = createArchivoMemoria(destino.id, 'memoria.md', destinoContenido);
      const archivoOrigen = createArchivoMemoria(origen.id, 'memoria.md', origenContenido);
      const archivos = [archivoDestino, archivoOrigen];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect(result.archivos.length).toBe(1);
      const filePlan = result.archivos[0];
      expect(filePlan.accion).toBe('omitir');
      expect(filePlan.bytesQueEntran).toBe(0);
      expect(filePlan.desde).toEqual([]);
      expect(result.resumen.archivosOmitidos).toBe(1);
      expect(result.resumen.bytes).toBe(0);
    });

    it('should handle multiple origenes and only add new sections from each', () => {
      const destinoContenido = '---\ntype: memory\n---\n\n# Memoria\n\nBase.';
      const origen1Contenido = '---\ntype: memory\n---\n\n# Memoria\n\nBase.\n\n## Sección A\nContenido A.';
      const origen2Contenido = '---\ntype: memory\n---\n\n# Memoria\n\nBase.\n\n## Sección B\nContenido B.';
      const destino = createMockBrain('destino', 'Destino');
      const origen1 = createMockBrain('origen1', 'Origen 1');
      const origen2 = createMockBrain('origen2', 'Origen 2');
      const archivoDestino = createArchivoMemoria(destino.id, 'memoria.md', destinoContenido);
      const archivoOrigen1 = createArchivoMemoria(origen1.id, 'memoria.md', origen1Contenido);
      const archivoOrigen2 = createArchivoMemoria(origen2.id, 'memoria.md', origen2Contenido);
      const archivos = [archivoDestino, archivoOrigen1, archivoOrigen2];
      const result = planFusion({
        destino,
        origenes: [origen1, origen2],
        archivos,
        prefs,
        fecha
      });
      expect(result.archivos.length).toBe(1);
      const filePlan = result.archivos[0];
      expect(filePlan.accion).toBe('anexar');
      expect(filePlan.contenido).toContain('Base.');
      expect(filePlan.contenido).toContain('## Fusionado de «Origen 1»');
      expect(filePlan.contenido).toContain('Contenido A.');
      expect(filePlan.contenido).toContain('## Fusionado de «Origen 2»');
      expect(filePlan.contenido).toContain('Contenido B.');
      expect(filePlan.desde).toContain(origen1.id);
      expect(filePlan.desde).toContain(origen2.id);
    });

    it('should not add sections already present in destino (template header not a section)', () => {
      const destinoContenido = '---\ntype: memory\n---\n\n# Memoria\n\nHechos/estado genéricos (fallback).\n\n## Actualización automática de Astraura · 10/1\nActualización 1.\n\n## Actualización automática de Astraura · 10/2\nActualización 2.';
      const origenContenido = '---\ntype: memory\n---\n\n# Memoria\n\nHechos/estado genéricos (fallback).\n\n## Actualización automática de Astraura · 10/1\nActualización 1.\n\n## Actualización automática de Astraura · 10/2\nActualización 2.\n\n## Actualización automática de Astraura · 10/3\nActualización 3.';
      const destino = createMockBrain('destino', 'Destino');
      const origen = createMockBrain('origen', 'Origen');
      const archivoDestino = createArchivoMemoria(destino.id, 'memory.md', destinoContenido);
      const archivoOrigen = createArchivoMemoria(origen.id, 'memory.md', origenContenido);
      const archivos = [archivoDestino, archivoOrigen];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect(result.archivos.length).toBe(1);
      const filePlan = result.archivos[0];
      expect(filePlan.accion).toBe('anexar');
      expect(filePlan.contenido).toContain('Actualización 3.');
      expect(filePlan.contenido).toContain('Actualización 1.');
      expect(filePlan.contenido).toContain('Actualización 2.');
      const fusionCount = (filePlan.contenido.match(/## Fusionado de/g) || []).length;
      expect(fusionCount).toBe(1);
    });

    it('should not add anything when re-running fusion on already-fused result', () => {
      const destinoContenido = '---\ntype: memory\n---\n\n# Memoria\n\nHechos/estado genéricos (fallback).\n\n## Actualización automática de Astraura · 10/1\nActualización 1.\n\n## Actualización automática de Astraura · 10/2\nActualización 2.\n\n## Actualización automática de Astraura · 10/3\nActualización 3.\n\n## Fusionado de «Origen» (abcdefgh) · 2026-10-13\nActualización 3.';
      const origenContenido = '---\ntype: memory\n---\n\n# Memoria\n\nHechos/estado genéricos (fallback).\n\n## Actualización automática de Astraura · 10/1\nActualización 1.\n\n## Actualización automática de Astraura · 10/2\nActualización 2.\n\n## Actualización automática de Astraura · 10/3\nActualización 3.';
      const destino = createMockBrain('destino', 'Destino');
      const origen = createMockBrain('origen', 'Origen');
      const archivoDestino = createArchivoMemoria(destino.id, 'memory.md', destinoContenido);
      const archivoOrigen = createArchivoMemoria(origen.id, 'memory.md', origenContenido);
      const archivos = [archivoDestino, archivoOrigen];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect(result.archivos.length).toBe(1);
      const filePlan = result.archivos[0];
      expect(filePlan.accion).toBe('omitir');
      expect(filePlan.bytesQueEntran).toBe(0);
      expect(filePlan.desde).toEqual([]);
    });

    it('should merge includes without duplicates', () => {
      const includesDestino = JSON.stringify({
        vaults: ['vault1'],
        backends: ['backend1'],
        personalities: ['pers1'],
        runtimes: ['rt1'],
        tokens: ['token1'],
        memories: ['mem1'],
        connections: ['conn1'],
        bindScope: true,
        permissions: [{ who: 'user1', level: 'read' }],
        aiProvider: 'openai'
      });
      const includesOrigen = JSON.stringify({
        vaults: ['vault2'],
        backends: ['backend1'],
        personalities: ['pers2'],
        runtimes: ['rt2'],
        tokens: ['token2'],
        memories: ['mem1'],
        connections: ['conn2'],
        bindScope: false,
        permissions: [{ who: 'user2', level: 'write' }],
        aiProvider: 'anthropic'
      });
      const destino = createMockBrain('destino', 'Destino', includesDestino);
      const origen = createMockBrain('origen', 'Origen', includesOrigen);
      const archivos = [
        createArchivoMemoria(destino.id, 'includes', includesDestino),
        createArchivoMemoria(origen.id, 'includes', includesOrigen)
      ];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect(result.includes.vaults).toEqual(['vault1', 'vault2']);
      expect(result.includes.backends).toEqual(['backend1']);
      expect(result.includes.personalities).toEqual(['pers1', 'pers2']);
      expect(result.includes.bindScope).toBe(true);
      expect(result.includes.aiProvider).toBe('openai');
      expect(result.includes.permissions).toHaveLength(2);
    });

    it('should merge servers by id and deduplicate by endpoint', () => {
      const serversDestino = JSON.stringify([
        { id: 's1', endpoint: 'https://api.example.com', name: 'Server 1' },
        { id: 's2', endpoint: '', name: 'Server 2' }
      ]);
      const serversOrigen = JSON.stringify([
        { id: 's1', endpoint: 'https://api.example.com', name: 'Server 1 Duplicate' },
        { id: 's3', endpoint: 'https://other.example.com', name: 'Server 3' },
        { id: 's4', endpoint: '', name: 'Server 4' }
      ]);
      const destino = createMockBrain('destino', 'Destino', undefined, serversDestino);
      const origen = createMockBrain('origen', 'Origen', undefined, serversOrigen);
      const archivos = [
        createArchivoMemoria(destino.id, 'servers', serversDestino),
        createArchivoMemoria(origen.id, 'servers', serversOrigen)
      ];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect(result.servers).toHaveLength(4);
      const endpoints = result.servers.map(s => s.endpoint).filter(Boolean);
      expect(new Set(endpoints).size).toBe(endpoints.length);
    });

    it('should merge config with destino winning and add fusionados', () => {
      const configDestino = JSON.stringify({ key1: 'destino', fusionados: ['old1'] });
      const configOrigen = JSON.stringify({ key2: 'origen', key1: 'origen-should-not-win' });
      const destino = createMockBrain('destino', 'Destino', undefined, undefined, configDestino);
      const origen = createMockBrain('origen', 'Origen', undefined, undefined, configOrigen);
      const archivos = [
        createArchivoMemoria(destino.id, 'config', configDestino),
        createArchivoMemoria(origen.id, 'config', configOrigen)
      ];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect(result.config.key1).toBe('destino');
      expect(result.config.key2).toBe('origen');
      expect(result.config.fusionados).toContain('origen');
      expect(result.config.fusionados).toContain('old1');
      expect(result.config.fusionadoEn).toBe(fecha);
    });

    it('should merge prefs: absent key copied, arrays union by id, objects destino wins with fill', () => {
      const prefsDestino = JSON.stringify({
        listWithId: [{ id: 'a', val: 1 }],
        listPrimitive: ['x', 'y'],
        obj: { a: 1 },
        primitive: 'destino'
      });
      const prefsOrigen = JSON.stringify({
        listWithId: [{ id: 'b', val: 2 }, { id: 'a', val: 99 }],
        listPrimitive: ['y', 'z'],
        obj: { b: 2, a: 99 },
        primitive: 'origen',
        newKey: 'new'
      });
      const destino = createMockBrain('destino', 'Destino', undefined, undefined, undefined, prefsDestino);
      const origen = createMockBrain('origen', 'Origen', undefined, undefined, undefined, prefsOrigen);
      const archivos = [
        createArchivoMemoria(destino.id, 'prefs', prefsDestino),
        createArchivoMemoria(origen.id, 'prefs', prefsOrigen)
      ];
      const result = planFusion({
        destino,
        origenes: [origen],
        archivos,
        prefs,
        fecha
      });
      expect((result.prefs.listWithId as Array<{ id: string }>).length).toBe(2);
      expect((result.prefs.listWithId as Array<{ id: string }>).map(x => x.id)).toEqual(['a', 'b']);
      expect(result.prefs.listPrimitive).toEqual(['x', 'y', 'z']);
      expect(result.prefs.obj).toEqual({ a: 1, b: 2 });
      expect(result.prefs.primitive).toBe('destino');
      expect(result.prefs.newKey).toBe('new');
    });
  });
});