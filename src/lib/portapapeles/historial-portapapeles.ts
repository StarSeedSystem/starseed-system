/**
 * HISTORIAL DEL PORTAPAPELES DEL OS (DCK1220A).
 * ════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/control-directo-freefall-1217.md` §9 («Portapapeles»).
 * QUÉ: lo copiado dentro de StarSeed OS, para volver a copiarlo desde el dock.
 * Reglas: con tope de elementos; se puede pausar, borrar, fijar y quitar; nunca
 * apunta lo que parece una clave ni lo copiado de un campo seguro (eso lo decide
 * quien llama, que conoce el elemento de origen).
 * Privacidad: vive SOLO en la memoria de esta pestaña. No se guarda en el disco ni
 * viaja a la cuenta: el almacén cifrado del contrato está pendiente, y sin cifrado no
 * se persiste nada copiado. Módulo puro (sin React ni `node:*`).
 */

export const TOPE_PORTAPAPELES = 25;
/** Textos más largos se recortan (el historial es para fragmentos, no para archivos). */
export const LARGO_MAXIMO = 20_000;

export interface ElementoPortapapeles {
  id: string;
  texto: string;
  fijado: boolean;
  /** ms epoch de la última vez que se copió. */
  t: number;
}

export interface HistorialPortapapeles {
  /** Apunta un texto copiado. Devuelve false si no se apuntó (vacío, pausa, secreto). */
  anotar: (texto: string) => boolean;
  /** Fijados primero; después lo más nuevo. */
  elementos: () => ElementoPortapapeles[];
  fijar: (id: string, fijado: boolean) => void;
  quitar: (id: string) => void;
  /** Borra todo lo que no está fijado. */
  borrar: () => void;
  pausar: (pausado: boolean) => void;
  pausado: () => boolean;
  suscribir: (fn: () => void) => () => void;
}

const PATRONES_SECRETO: RegExp[] = [
  /^(sk|pk|rk)-[A-Za-z0-9_-]{16,}$/,
  /^(ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{16,}$/,
  /^xox[abpors]-[A-Za-z0-9-]{10,}$/,
  /^AKIA[0-9A-Z]{16}$/,
  /^eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /^(gsk|nvapi|hf)_[A-Za-z0-9_-]{16,}$/,
];

/** ¿Parece una clave, un token o una contraseña generada? (sin espacios y con mucha mezcla) */
export function pareceSecreto(texto: string): boolean {
  const t = texto.trim();
  if (PATRONES_SECRETO.some((re) => re.test(t))) return true;
  if (/\s/.test(t) || t.length < 24 || t.length > 200) return false;
  // Una URL o una ruta no es un secreto por ser larga.
  if (/^(https?:\/\/|\/|~\/|[A-Za-z]:\\)/.test(t)) return false;
  const clases = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(t)).length;
  return clases >= 3 && new Set(t).size >= 16;
}

export function crearHistorialPortapapeles(tope = TOPE_PORTAPAPELES): HistorialPortapapeles {
  let lista: ElementoPortapapeles[] = [];
  let enPausa = false;
  let siguiente = 0;
  const oyentes = new Set<() => void>();
  const avisar = () => {
    for (const fn of oyentes) {
      try { fn(); } catch { /* un oyente roto no frena a los demás */ }
    }
  };
  const ordenar = (l: ElementoPortapapeles[]) =>
    [...l].sort((a, b) => Number(b.fijado) - Number(a.fijado) || b.t - a.t);

  function recortar() {
    const fijados = lista.filter((e) => e.fijado);
    const sueltos = lista.filter((e) => !e.fijado).sort((a, b) => b.t - a.t);
    lista = [...fijados, ...sueltos.slice(0, Math.max(0, tope - fijados.length))];
  }

  return {
    anotar(texto) {
      if (enPausa || typeof texto !== "string") return false;
      const limpio = texto.length > LARGO_MAXIMO ? texto.slice(0, LARGO_MAXIMO) : texto;
      if (!limpio.trim() || pareceSecreto(limpio)) return false;
      const ahora = Math.max(Date.now(), ...lista.map((e) => e.t + 1));
      const existente = lista.find((e) => e.texto === limpio);
      if (existente) {
        existente.t = ahora;
      } else {
        lista.push({ id: `pp-${ahora}-${siguiente++}`, texto: limpio, fijado: false, t: ahora });
      }
      recortar();
      avisar();
      return true;
    },
    elementos: () => ordenar(lista).map((e) => ({ ...e })),
    fijar(id, fijado) {
      const e = lista.find((x) => x.id === id);
      if (!e || e.fijado === fijado) return;
      e.fijado = fijado;
      recortar();
      avisar();
    },
    quitar(id) {
      const antes = lista.length;
      lista = lista.filter((e) => e.id !== id);
      if (lista.length !== antes) avisar();
    },
    borrar() {
      lista = lista.filter((e) => e.fijado);
      avisar();
    },
    pausar(p) {
      if (enPausa === p) return;
      enPausa = p;
      avisar();
    },
    pausado: () => enPausa,
    suscribir(fn) {
      oyentes.add(fn);
      return () => { oyentes.delete(fn); };
    },
  };
}

/** El historial de esta pestaña (uno para todo el OS). */
export const portapapelesOS: HistorialPortapapeles = crearHistorialPortapapeles();
