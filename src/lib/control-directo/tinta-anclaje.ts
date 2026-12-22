/**
 * Tinta anclada a elementos `#N` y a la página: sigue el scroll y los cambios de tamaño, se quita si el
 * elemento desaparece y nunca se dibuja sobre campos seguros ni superficies propias.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), anclaje de tinta.
 * La capa visual dibuja `trazos()` de aquí (no los de `CapaTinta`) y llama a `reubicar()` tras scroll o resize.
 */
import type { Orden, Punto, Rect } from "./gramatica-tipos";
import { verboBase } from "./gramatica-dibujo";
import { esSecretoDom, esSuperficiePropia, SELECTOR_SUPERFICIES_PROPIAS } from "./tabla-elementos";
import type { CapaTinta, ResultadoTinta, Trazo } from "./tinta";
import { colocar, colocarEnElemento, type Geometria } from "./tinta-geometria";

/** Sirve `TablaPublicada.dom` tal cual. */
export interface TablaAnclable {
  readonly entradas: readonly { readonly info: { readonly n?: number }; readonly ref: Element }[];
}
type Ancla = { el: Element } | { scroll: Punto; base: Geometria };
type Codigo = "secure_field" | "off_target_element";

const rectDeElemento = (el: Element): Rect | null => {
  const r = el.getBoundingClientRect();
  return el.isConnected && (r.width > 0 || r.height > 0) ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
};
const vetoDe = (el: Element): Codigo | null =>
  esSuperficiePropia(el) ? "off_target_element" : esSecretoDom(el) ? "secure_field" : null;

/** Con coordenadas: ¿algún punto señalado cae en un campo seguro o en una superficie propia? */
function vetoEnPuntos(g: Geometria, vista: { w: number; h: number }): Codigo | null {
  const centro = { x: g.rect.x + g.rect.w / 2, y: g.rect.y + g.rect.h / 2 };
  const puntos = [g.punta?.en ?? centro, ...g.puntos];
  // También los hijos de una superficie propia: su capa puede medir 0×0 y lo visible ser el hijo.
  const hijos = SELECTOR_SUPERFICIES_PROPIAS.split(",").map((s) => `${s.trim()} *`).join(", ");
  const selector = `input, textarea, [data-secreto], [data-campo-seguro], ${SELECTOR_SUPERFICIES_PROPIAS}, ${hijos}`;
  for (const el of Array.from(document.querySelectorAll(selector))) {
    if (el.closest("[data-tinta]")) continue; // la propia tinta ya dibujada no veta la siguiente
    const r = rectDeElemento(el);
    // Una capa que cubre toda la vista no es un sitio: si contara, no se podría dibujar nada.
    if (!r || (r.w >= vista.w && r.h >= vista.h)) continue;
    if (!puntos.some((p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h)) continue;
    const veto = vetoDe(el);
    if (veto) return veto;
  }
  return null;
}

function desplazar(g: Geometria, dx: number, dy: number): Geometria {
  const m = <T extends Punto>(q: T): T => ({ ...q, x: q.x + dx, y: q.y + dy });
  const punta = g.punta && {
    en: m(g.punta.en),
    esquinas: [m(g.punta.esquinas[0]), m(g.punta.esquinas[1])] as [Punto, Punto],
    control: g.punta.control && m(g.punta.control),
  };
  return { ...g, rect: m(g.rect), puntos: g.puntos.map(m), ancla: m(g.ancla), ...(g.centro ? { centro: m(g.centro) } : {}), ...(punta ? { punta } : {}) };
}

export function anclarTinta(capa: CapaTinta, tabla: TablaAnclable, vista?: { w: number; h: number }) {
  const anclas = new Map<string, Ancla>();
  const movidas = new Map<string, Geometria>();
  let serie = 0;
  const verVista = () => vista ?? { w: window.innerWidth, h: window.innerHeight };
  const trazos = (): readonly Trazo[] =>
    capa.trazos().map((z) => { const geometria = movidas.get(z.id); return geometria ? { ...z, geometria } : z; });

  return {
    trazos,

    /** `actual`: la tabla del turno en curso, si ya no es la del anclaje inicial. */
    aplicar(orden: Orden, actual: TablaAnclable = tabla): ResultadoTinta {
      const forma = verboBase(orden.verbo);
      if (forma === "clear" || forma === "erase") return capa.aplicar(orden);
      const args = orden.args as { el?: number; id?: string };
      const el = args.el === undefined ? undefined : actual.entradas.find((e) => e.info.n === args.el)?.ref;
      const libre = args.el === undefined ? colocar(forma, orden.args as Parameters<typeof colocar>[1]) : null;
      const veto = el?.isConnected ? vetoDe(el) : libre ? vetoEnPuntos(libre, verVista()) : null;
      if (veto) {
        const motivo = veto === "secure_field" ? "es un campo de contraseña o de código" : "es del orbe, el compañero o un panel del control directo";
        return { ok: false, codigo: veto, motivo: `${veto}: ${motivo}: no se dibuja encima` };
      }
      // Todo trazo lleva nombre: es la forma pública de `CapaTinta` para borrar solo ese.
      const conId = { ...orden, args: { ...orden.args, id: args.id ?? `ancla-${++serie}` } } as Orden;
      const res = capa.aplicar(conId, () => (el ? rectDeElemento(el) : null));
      if (res.ok && res.trazo?.geometria) {
        anclas.set(res.trazo.id, el ? { el } : { scroll: { x: window.scrollX, y: window.scrollY }, base: res.trazo.geometria });
      }
      return res;
    },

    reubicar(): void {
      for (const z of capa.trazos()) {
        const a = anclas.get(z.id);
        if (!a) continue;
        if ("base" in a) {
          movidas.set(z.id, desplazar(a.base, a.scroll.x - window.scrollX, a.scroll.y - window.scrollY));
          continue;
        }
        const r = rectDeElemento(a.el);
        const g = r && !vetoDe(a.el) ? colocarEnElemento(z.forma, r, verVista()) : null;
        if (g) movidas.set(z.id, g);
        else capa.aplicar({ tipo: "orden", verbo: "erase", args: { id: z.args.id }, raw: "erase", indice: 0, fuente: null } as Orden);
      }
      const ids = new Set(capa.trazos().map((z) => z.id));
      for (const id of anclas.keys()) if (!ids.has(id)) { anclas.delete(id); movidas.delete(id); }
    },
  };
}
