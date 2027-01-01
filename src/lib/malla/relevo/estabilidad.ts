/**
 * relevo/estabilidad — cuánto se puede contar con cada neurona como puente, según lo medido aquí (PUE0101A · 2027-01-01).
 * Contrato: `architecture/puentes-entre-neuronas-0101.md` §2. Módulo PURO: la hora y el almacén se inyectan. Nunca lanza.
 *
 * Maggasukha (01-01): «cualquier nodo con conexión fija podría servir como el A1 (como la Maggabox, aunque si es menos
 * estable se podrían preferir quizá otras, relativamente)». Por eso es un peso y no un veto: entre dos puentes parecidos gana
 * el que menos se corta; uno inestable pero mucho más rápido, o el único que hay, se sigue usando.
 *
 * Un corte NO cuenta si seguramente es mío: si cae más de una vecina a la vez, si me quedo sin ninguna (cambié de red) o si
 * esta neurona estuvo suspendida. Tampoco si la vecina vuelve antes de `ASENTAR_MS`.
 */

/** Un corte pierde la mitad de su peso en este tiempo. */
export const VIDA_MEDIA_MS = 6 * 3_600_000;
export const ASENTAR_MS = 10_000;
/** Sin mirar más de esto, la página estuvo parada: lo que falte al volver no se le achaca a nadie. */
const SUSPENSION_MS = 30_000;
/** Con menos tiempo conectada que esto, una vecina aún no está probada. */
export const PROBADA_MS = 3_600_000;
const PESO_SIN_PROBAR = 1.15;
const PESO_POR_CORTE = 0.25;
const PESO_MAXIMO = 3;
const GUARDAR_CADA_MS = 5 * 60_000;
const OLVIDAR_MS = 7 * 86_400_000;
const MAX_NEURONAS = 40;
const MAX_CORTES = 30;
export const CLAVE_ESTABILIDAD = "starseed.malla.relevo.estabilidad.v1";

interface Historial {
  cortes: number[];
  /** Tiempo total conectada. */
  arribaMs: number;
  visto: number;
}

export interface AlmacenTexto {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

const numero = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;

function leer(almacen: AlmacenTexto | null): Map<string, Historial> {
  const out = new Map<string, Historial>();
  try {
    const o = JSON.parse(almacen?.getItem(CLAVE_ESTABILIDAD) ?? "{}") as Record<string, Partial<Historial>>;
    for (const [n, h] of Object.entries(o).slice(0, MAX_NEURONAS)) {
      if (!h || !Array.isArray(h.cortes) || !numero(h.arribaMs) || !numero(h.visto)) continue;
      out.set(n, { cortes: h.cortes.filter(numero).slice(-MAX_CORTES), arribaMs: h.arribaMs, visto: h.visto });
    }
  } catch {
    /* historial ilegible: se empieza de cero */
  }
  return out;
}

export class RegistroEstabilidad {
  private historial: Map<string, Historial>;
  private presentes = new Set<string>();
  /** Vecinas que acaban de caer, a la espera de saber si el corte es suyo. */
  private caidas = new Map<string, { t: number; mia: boolean }>();
  private ultima: number | null = null;
  private guardado = 0;

  constructor(private almacen: AlmacenTexto | null = null) {
    this.historial = leer(almacen);
  }

  /** Las vecinas con carril abierto ahora. Llamar cada pocos segundos. Devuelve las que suman un corte suyo. */
  observar(presentes: ReadonlySet<string>, ahora: number): string[] {
    const paso = this.ultima === null ? null : ahora - this.ultima;
    this.ultima = ahora;
    const cortadas: string[] = [];
    if (paso === null || paso < 0 || paso > SUSPENSION_MS) {
      this.caidas.clear();
    } else {
      for (const n of this.presentes) {
        if (presentes.has(n)) this.de(n).arribaMs += paso;
        else this.caidas.set(n, { t: ahora, mia: false });
      }
      for (const n of presentes) this.caidas.delete(n);
      if (this.caidas.size > 1 || presentes.size === 0) for (const c of this.caidas.values()) c.mia = true;
      for (const [n, c] of this.caidas) {
        if (ahora - c.t < ASENTAR_MS) continue;
        this.caidas.delete(n);
        if (c.mia) continue;
        const h = this.de(n);
        h.cortes = [...h.cortes, c.t].slice(-MAX_CORTES);
        cortadas.push(n);
      }
    }
    for (const n of presentes) this.de(n).visto = ahora;
    this.presentes = new Set(presentes);
    if (cortadas.length || ahora - this.guardado >= GUARDAR_CADA_MS) this.guardar(ahora);
    return cortadas;
  }

  /** Por cuánto se multiplica el coste de ir por esta neurona: 1 = probada y sin cortes; 3 = lo peor. */
  peso(n: string, ahora: number): number {
    const h = this.historial.get(n);
    const cortes = (h?.cortes ?? []).reduce((s, t) => s + 0.5 ** (Math.max(0, ahora - t) / VIDA_MEDIA_MS), 0);
    const base = (h?.arribaMs ?? 0) >= PROBADA_MS ? 1 : PESO_SIN_PROBAR;
    return Math.min(PESO_MAXIMO, base + cortes * PESO_POR_CORTE);
  }

  private de(n: string): Historial {
    let h = this.historial.get(n);
    if (!h) this.historial.set(n, (h = { cortes: [], arribaMs: 0, visto: 0 }));
    return h;
  }

  private guardar(ahora: number): void {
    this.guardado = ahora;
    const vivas = [...this.historial].filter(([, h]) => ahora - h.visto < OLVIDAR_MS).sort((a, b) => b[1].visto - a[1].visto);
    this.historial = new Map(vivas.slice(0, MAX_NEURONAS));
    try {
      this.almacen?.setItem(CLAVE_ESTABILIDAD, JSON.stringify(Object.fromEntries(this.historial)));
    } catch {
      /* sin sitio: se sigue en memoria */
    }
  }
}
