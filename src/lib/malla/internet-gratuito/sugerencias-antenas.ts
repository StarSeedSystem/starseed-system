/**
 * internet-gratuito/sugerencias-antenas — cómo colocar cada nodo según las antenas y cables que tiene (INT1222-I).
 * PURO. Reglas fijas: funcionan sin internet y sin gastar IA. Astraura las explica cuando la persona lo pide.
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §3.
 */

/** Lo que dice el lado de Node (`puerta.cjs` › `antenasDelNodo`). `null` = el sistema no lo dice. */
export interface AntenasNodo {
  so: string;
  antenas: { daInternet: boolean; emite: boolean | null; aLaVez: boolean | null }[];
  cables: { conectado: boolean; daInternet: boolean }[];
}

export interface NodoConAntenas extends AntenasNodo {
  id: string;
  nombre: string;
  esEste?: boolean;
  /** INT1222-AD · Cortes que vienen del router, vistos en este aparato. */
  cortes?: CortesRouter | null;
}

/** INT1222-AD · Tras quedarse sin internet: cuántas veces lo cambió el router de antena en el cuarto de hora anterior. */
export interface CortesRouter {
  cambios: number;
  visto: number;
}

/** Un cambio suelto es normal (alguien se aleja del router). Medido con el fallo: 16 en diez minutos. */
const CAMBIOS_MIN = 5;
/** Pasado este tiempo sin verlo, se da por arreglado. */
const CORTES_VIGENCIA_MS = 24 * 60 * 60_000;

export function sanearCortes(crudo: unknown, ahora: number): CortesRouter | null {
  const { cambios, visto } = (crudo && typeof crudo === "object" ? crudo : {}) as { cambios?: unknown; visto?: unknown };
  return typeof cambios === "number" && cambios >= CAMBIOS_MIN && typeof visto === "number" && ahora - visto < CORTES_VIGENCIA_MS ? { cambios, visto } : null;
}

export interface SugerenciaAntenas {
  /** Estable mientras la situación no cambie: con esto se evita repetir un aviso. */
  id: string;
  nodo: string;
  esEste: boolean;
  titulo: string;
  texto: string;
  pasos: string[];
}

const ENCENDER = "En el nodo, enciéndelo en StarSeed OS › Red Mesh › «Emitir el Wi-Fi gratis» o, si no aparece, en su terminal: sudo bash deploy/internet-gratuito/nodo-linux.sh --activar --auto";

export function sanearAntenas(crudo: unknown): AntenasNodo | null {
  const o = crudo as { so?: unknown; antenas?: unknown; cables?: unknown } | null;
  if (!o || typeof o !== "object" || typeof o.so !== "string" || !Array.isArray(o.antenas) || !Array.isArray(o.cables)) return null;
  const dice = (x: unknown): boolean | null => (typeof x === "boolean" ? x : null);
  const objetos = (l: unknown[]) => l.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, 8);
  return {
    so: o.so.slice(0, 20),
    antenas: objetos(o.antenas).map((a) => ({ daInternet: a.daInternet === true, emite: dice(a.emite), aLaVez: dice(a.aLaVez) })),
    cables: objetos(o.cables).map((c) => ({ conectado: c.conectado === true, daInternet: c.daInternet === true })),
  };
}

function paraNodo(n: NodoConAntenas): Omit<SugerenciaAntenas, "nodo" | "esEste"> | null {
  const id = (que: string) => `${n.id}:${que}`;
  const recibe = n.antenas.find((a) => a.daInternet);
  const puertoLibre = n.cables.some((c) => !c.conectado);
  if (n.so === "darwin") {
    if (!recibe || !puertoLibre) return null;
    return {
      id: id("mac-cable"),
      titulo: `Conecta ${n.nombre} por cable al router`,
      texto: "Con internet por cable, su antena Wi-Fi queda libre para enlazarse con otros aparatos de la malla.",
      pasos: ["Conecta un cable de red entre el router y el puerto Ethernet.", "Deja el Wi-Fi encendido: StarSeed OS lo usa para la malla."],
    };
  }
  if (n.so !== "linux" || !n.antenas.length) return null;
  if (n.antenas.some((a) => !a.daInternet && a.emite) && (recibe || n.cables.some((c) => c.daInternet))) {
    return {
      id: id("libre"),
      titulo: `${n.nombre} puede ofrecer Wi-Fi gratuito`,
      texto: "Tiene una antena libre para repartir internet. Si ya lo encendiste, no hay nada que hacer.",
      pasos: [ENCENDER],
    };
  }
  if (!recibe) return null;
  if (recibe.emite && recibe.aLaVez) {
    return {
      id: id("misma"),
      titulo: `${n.nombre} puede repartir Wi-Fi sin cable`,
      texto: "Su antena recibe del router y emite a la vez, con la mitad de velocidad. Con un cable de red iría a velocidad completa.",
      pasos: [ENCENDER, ...(puertoLibre ? ["Cuando conectes un cable, el nodo cambia solo."] : [])],
    };
  }
  return {
    id: id(puertoLibre ? "cable" : "usb"),
    titulo: puertoLibre ? `Conecta ${n.nombre} por cable, o añade una antena` : `Añade una antena USB a ${n.nombre}`,
    texto: "Su única antena recibe internet y no puede repartirlo a la vez. Mientras tanto ayuda como relevo a los aparatos con StarSeed OS.",
    pasos: [
      ...(puertoLibre ? ["Conecta un cable de red entre el router y el nodo."] : []),
      `${puertoLibre ? "O conecta" : "Conecta"} una antena Wi-Fi USB que admita modo punto de acceso en Linux.`,
      `${ENCENDER}. Si lo haces antes, empieza a emitir en cuanto conectes el cable o la antena.`,
    ],
  };
}

/** INT1222-AD · Muchos routers empujan al aparato de 5 a 2,4 GHz; si él vuelve solo, no para. Se arregla en el router. */
function paraCortes(n: NodoConAntenas): Omit<SugerenciaAntenas, "nodo" | "esEste"> | null {
  if (!n.cortes || !n.antenas.some((a) => a.daInternet)) return null;
  return {
    id: `${n.id}:bandas`,
    titulo: `El router mueve a ${n.nombre} de banda y lo corta`,
    texto: `Se quedó sin internet, y en los 15 minutos anteriores el router lo cambió ${n.cortes.cambios} veces de antena. Suele pasar entre 2,4 y 5 GHz.`,
    pasos: [
      "Abre la página de administración del router. La dirección y la clave suelen estar en su etiqueta.",
      "En los ajustes de Wi-Fi, apaga el cambio automático de banda. Según la marca se llama Band Steering, Smart Connect o «red única».",
      "Si no aparece, pon un nombre distinto a la red de 2,4 GHz y a la de 5 GHz.",
      `Conecta ${n.nombre} a la de 5 GHz si está cerca del router, o a la de 2,4 GHz si está lejos.`,
    ],
  };
}

export function sugerirAntenas(nodos: readonly NodoConAntenas[]): SugerenciaAntenas[] {
  return nodos.flatMap((n) => [paraCortes(n), paraNodo(n)].flatMap((s) => (s ? [{ ...s, nodo: n.nombre, esEste: n.esEste === true }] : [])));
}

const si = (x: boolean | null) => (x === null ? "no se sabe" : x ? "sí" : "no");

/** Lo que ve la IA: capacidades y las sugerencias ya calculadas. Ni identificadores, ni redes, ni direcciones. */
export function encargoAstraura(nodos: readonly NodoConAntenas[], pregunta: string): { role: "system" | "user"; content: string }[] {
  const lista = nodos.map((n, i) => `Nodo ${i + 1} «${n.nombre}» (${n.so}). Antenas Wi-Fi: ${n.antenas.map((a) => `${a.daInternet ? "da internet" : "libre"}, emite: ${si(a.emite)}, recibe y emite a la vez: ${si(a.aLaVez)}`).join("; ") || "ninguna"}. Cables: ${n.cables.map((c) => (c.conectado ? "conectado" : "sin conectar")).join("; ") || "ninguno"}.`);
  const reglas = sugerirAntenas(nodos).map((s) => `- ${s.titulo}. ${s.texto} Pasos: ${s.pasos.join(" ")}`);
  return [
    {
      role: "system",
      content:
        "Ayudas a colocar los nodos de una malla Wi-Fi doméstica. Responde en español neutro, en menos de 180 palabras, con pasos numerados que pueda seguir una persona sin conocimientos de redes. Parte de las sugerencias calculadas y no las contradigas. Solo un nodo Linux o un router pueden emitir el Wi-Fi gratuito. No inventes modelos, precios ni órdenes de terminal: usa solo las que aparecen abajo. Si falta un dato, pregúntalo.",
    },
    { role: "user", content: `${lista.join("\n") || "No hay nodos medidos."}\n\nSugerencias calculadas:\n${reglas.join("\n") || "ninguna"}\n\nPregunta: ${pregunta.trim().slice(0, 500) || "¿Cuál es la mejor configuración y por dónde empiezo?"}` },
  ];
}

/* ── Cuándo avisar ── */

export interface AjustesSugerencias {
  avisar: boolean;
  /** Chats de grupo o de página donde la persona pidió publicar también las sugerencias. */
  chats: string[];
  /** Sugerencia → cuándo se avisó. Se olvida al resolverse, para avisar otra vez si vuelve. */
  avisadas: Record<string, number>;
}

export const CLAVE_SUGERENCIAS = "starseed.sugerencias-antenas.v1";

export function sanearAjustesSugerencias(crudo: unknown): AjustesSugerencias {
  const o = (crudo && typeof crudo === "object" ? crudo : {}) as Record<string, unknown>;
  const avisadas = o.avisadas && typeof o.avisadas === "object" ? Object.entries(o.avisadas).filter((e): e is [string, number] => typeof e[1] === "number") : [];
  return {
    avisar: o.avisar !== false,
    chats: Array.isArray(o.chats) ? o.chats.filter((x): x is string => typeof x === "string").slice(0, 20) : [],
    avisadas: Object.fromEntries(avisadas.slice(-50)),
  };
}

/** Qué se avisa ahora: solo lo de este aparato (cada nodo avisa de lo suyo) y una vez por situación. */
export function porAvisar(a: AjustesSugerencias, todas: readonly SugerenciaAntenas[], ahora: number): { avisos: SugerenciaAntenas[]; ajustes: AjustesSugerencias } {
  const mias = todas.filter((s) => s.esEste);
  const avisadas = Object.fromEntries(Object.entries(a.avisadas).filter(([id]) => mias.some((s) => s.id === id)));
  const avisos = a.avisar ? mias.filter((s) => !(s.id in avisadas)) : [];
  for (const s of avisos) avisadas[s.id] = ahora;
  return { avisos, ajustes: { ...a, avisadas } };
}
