import { describe, it, expect } from 'vitest';
import {
  construirGrafoCultura,
  elementosDeComunidad,
  esVisibleCultural,
  huecosDeCultura,
  idCultural,
  type ElementoCultural,
} from '../plantillas/cultura';

function el(parcial: Partial<ElementoCultural> & Pick<ElementoCultural, 'id' | 'tipo'>): ElementoCultural {
  return { titulo: `T ${parcial.id}`, ref: `/x/${parcial.id}`, ...parcial };
}

const BASE: ElementoCultural[] = [
  el({ id: 'lug', tipo: 'lugar' }),
  el({ id: 'ep', tipo: 'epoca' }),
  el({ id: 'cor', tipo: 'corriente' }),
  el({ id: 'aut', tipo: 'autor', lugarId: 'lug', epocaId: 'ep' }),
  el({ id: 'o1', tipo: 'obra', autorId: 'aut', corrienteId: 'cor', lugarId: 'lug', epocaId: 'ep' }),
  el({ id: 'o2', tipo: 'obra', autorId: 'aut', lugarId: 'lug', epocaId: 'ep' }),
];

describe('visibilidad', () => {
  it('lo privado ajeno no aparece, lo propio sí', () => {
    const privado = el({ id: 'p', tipo: 'obra', alcance: 'privado', dueno: 'ana' });
    expect(esVisibleCultural(privado, 'ana')).toBe(true);
    expect(esVisibleCultural(privado, 'luis')).toBe(false);
    expect(esVisibleCultural(privado)).toBe(false);
    expect(esVisibleCultural(el({ id: 'q', tipo: 'obra' }))).toBe(true);
  });

  it('el grafo omite lo privado ajeno y lo cuenta', () => {
    const r = construirGrafoCultura({
      elementos: [...BASE, el({ id: 'p', tipo: 'obra', alcance: 'privado', dueno: 'ana' })],
      observadorId: 'luis',
    });
    expect(r.grafo.nodos.has(idCultural('p'))).toBe(false);
    expect(r.omitidos).toBe(1);
  });
});

describe('construirGrafoCultura', () => {
  it('cuelga las obras de su autor y de su corriente, sin copiar contenido', () => {
    const r = construirGrafoCultura({ elementos: BASE, ahora: 1000 });
    expect(r.padres.get(idCultural('o1'))).toBe(idCultural('aut'));
    expect(r.padres.get(idCultural('o2'))).toBe(idCultural('aut'));
    expect(r.grafo.ramas.get(idCultural('cor'))).toEqual([idCultural('o1')]);
    for (const n of r.grafo.nodos.values()) expect(n.ref.length).toBeGreaterThan(0);
  });

  it('agrupa por los ejes de lugar y de época', () => {
    const r = construirGrafoCultura({ elementos: BASE });
    expect(r.porLugar.get(idCultural('lug'))).toEqual([idCultural('aut'), idCultural('o1'), idCultural('o2')]);
    expect(r.porEpoca.get(idCultural('ep'))?.length).toBe(3);
  });

  it('las influencias son aristas y no crean ciclos de padres', () => {
    const r = construirGrafoCultura({
      elementos: BASE,
      influencias: [
        { de: 'o1', a: 'o2' },
        { de: 'o2', a: 'o1' },
      ],
    });
    expect(r.grafo.aristas.filter((a) => a.tipo === 'deriva')).toHaveLength(2);
    expect(r.padres.get(idCultural('o1'))).toBe(idCultural('aut'));
  });
});

describe('huecosDeCultura', () => {
  it('señala obra sin autor, sin lugar, sin época, sin ref, duplicados e influencias ausentes', () => {
    const huecos = huecosDeCultura(
      [el({ id: 'a', tipo: 'obra', ref: ' ' }), el({ id: 'a', tipo: 'obra' })],
      [{ de: 'a', a: 'zz' }],
    );
    const motivos = huecos.map((h) => h.motivo);
    expect(motivos).toEqual(
      expect.arrayContaining(['sin-ref', 'obra-sin-autor', 'sin-lugar', 'sin-epoca', 'elemento-duplicado', 'influencia-ausente']),
    );
  });

  it('una constelación completa no tiene huecos', () => {
    expect(huecosDeCultura(BASE)).toEqual([]);
  });
});

describe('elementosDeComunidad', () => {
  it('convierte etiquetas en corrientes y eventos en obras por referencia', () => {
    const { elementos } = elementosDeComunidad({
      slug: 'c',
      eventSlugs: ['taller-musica-viva'],
      libraryTags: ['Musica'],
    });
    const obra = elementos.find((e) => e.tipo === 'obra');
    expect(obra?.ref).toBe('/evento/taller-musica-viva');
    expect(obra?.corrienteId).toBe('c:corriente:Musica');
    expect(elementosDeComunidad({ slug: 'c', eventSlugs: [], libraryTags: [] }).elementos).toEqual([]);
  });
});
