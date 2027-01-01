/*
 * permisos-inicio — la lista de permisos de cada neurona: qué hay, cómo está y qué pedir (PER1108A → PER1111S).
 * Contratos: architecture/permisos-y-control-del-dispositivo.md §5 (fase 1) y red-sin-dependencias.md §4.
 *
 * MÓDULO PURO: la máquina de estados de la lista y lo que se guarda. QUÉ permisos hay en cada sistema, cómo se
 * piden y para qué sirven NO vive aquí: lo dice el registro único `permisos-registro.ts`. Quien PIDE cada
 * permiso al sistema está en `permisos-inicio-ejecutor.ts`. Reglas que la máquina garantiza (y las pruebas vigilan):
 *  · de UNO en UNO: no se pide el siguiente hasta tener el resultado del anterior (macOS deja los avisos de
 *    privacidad pendientes y, mientras, la página no recibe clics: dos a la vez se pisan);
 *  · lo ya concedido (leído del sistema) no se pide nunca, ni la primera vez;
 *  · se puede omitir cada permiso o todo; lo omitido o negado no se vuelve a preguntar solo (queda en
 *    Ajustes › Permisos y antenas, donde se repasa cuando la persona quiera);
 *  · solo se abre sola si hay permisos NUEVOS que esa persona no vio (instalación o actualización);
 *  · lo que una fase posterior del contrato usará se ENSEÑA («llega con la fase N») pero no se pide.
 */

import {
  FASE_ACTUAL,
  VERSION_REGISTRO,
  accionDe,
  esAccionable,
  registroDe,
  sistemaDePermisos,
  IDS_PERMISO,
  type DefPermiso as DefRegistro,
  type EstadoSistema,
  type IdPermiso as IdRegistro,
  type SistemaPermisos,
} from "./permisos-registro";
import {
  PISTA_DENEGADO,
  celdaDe,
  estadoDesdeLectura,
  planDeApertura,
  type Estado as EstadoMatriz,
  type Lectura as LecturaMatriz,
  type Medio as MedioMatriz,
  type Permiso as PermisoMatriz,
} from "@/lib/permisos/matriz";

export type SistemaAsistente = SistemaPermisos;
export type IdPermiso = IdRegistro;
export type DefPermiso = DefRegistro;
export type ResultadoPermiso = "concedido" | "denegado" | "omitido" | "no-disponible";
export type EstadosSistema = Partial<Record<IdPermiso, EstadoSistema>>;

/** Sube cuando se AÑADE un permiso que se pide (lo marca el registro). */
export const VERSION_ASISTENTE = VERSION_REGISTRO;
export const CLAVE_PERMISOS_INICIO = "starseed.permisos-inicio.v1";
export const EVENTO_ABRIR_ASISTENTE = "starseed:permisos-inicio-abrir";

/** macOS, Android, Windows y Linux (X11 o Wayland). Otro sistema: sin lista. */
export function sistemaDeAsistente(plataforma: string, sesion?: string | null): SistemaAsistente | null {
  return sistemaDePermisos(plataforma, sesion);
}

/** Todo lo que la lista enseña en este sistema (agrupado y en orden). */
export function catalogoDe(sistema: SistemaAsistente): DefPermiso[] {
  return registroDe(sistema);
}

/* ══════════════════════════ La matriz permiso × medio (PRM1119) ══════════════════════════ */

/** El medio de `src/lib/permisos/matriz.ts` que corresponde a cada sistema de la lista. */
const MEDIO_DE_MATRIZ: Record<SistemaAsistente, MedioMatriz> = {
  macos: "macos",
  android: "android",
  windows: "windows",
  "linux-x11": "linux",
  "linux-wayland": "linux",
};

/** Los ids del registro que son el mismo permiso que una celda de la matriz. */
const PERMISO_DE_MATRIZ: Partial<Record<IdPermiso, PermisoMatriz>> = {
  microfono: "microfono",
  camara: "camara",
  pantalla: "pantalla",
  accesibilidad: "accesibilidad",
  "monitor-entrada": "entrada-virtual",
  ubicacion: "ubicacion",
  "ubicacion-wifi": "ubicacion",
  bluetooth: "bluetooth",
  cercanos: "bluetooth",
  "red-local": "red-local",
  notificaciones: "notificaciones",
  arranque: "segundo-plano",
  bateria: "energia",
  carpetas: "archivos",
  "disco-completo": "archivos",
  "todos-archivos": "archivos",
};

/** Lo leído del sistema, en el vocabulario de la matriz. Puro. */
function lecturaDeMatriz(estado: EstadoSistema | undefined): LecturaMatriz {
  switch (estado) {
    case "concedido":
      return { soportado: true, concedido: true };
    case "denegado":
      return { soportado: true, concedido: false, diceDenegado: true };
    case "no-aplica":
      return { soportado: false, concedido: false };
    case "desconocido":
      return { soportado: true, concedido: false, ilegible: true };
    default:
      return { soportado: true, concedido: false };
  }
}

/** Lo que la matriz manda para este permiso, o null si el medio no lo contempla. Puro. */
function accionMatrizDe(
  sistema: SistemaAsistente,
  id: IdPermiso,
  estado: EstadoSistema | undefined,
): ReturnType<typeof accionDe> | null {
  const permiso = PERMISO_DE_MATRIZ[id];
  if (!permiso) return null;
  const medio = MEDIO_DE_MATRIZ[sistema];
  if (celdaDe(medio, permiso).deteccion === "no-aplica") return null;
  const estados: Partial<Record<PermisoMatriz, EstadoMatriz>> = {};
  estados[permiso] = estadoDesdeLectura(medio, permiso, lecturaDeMatriz(estado));
  const fila = planDeApertura(medio, estados, "abrir").find((f) => f.permiso === permiso);
  return fila ? fila.accion : null;
}

/**
 * La acción que toca a `d` en este estado. La del registro; lo denegado a mano manda a la
 * matriz, que decide si el medio tiene pantalla de Ajustes y no se vuelve a pedir solo.
 */
function accionConMatriz(
  sistema: SistemaAsistente | null,
  def: DefPermiso,
  estado: EstadoSistema | undefined,
  yaPedido: boolean,
): ReturnType<typeof accionDe> {
  const base = accionDe(def, estado, yaPedido);
  if (!sistema || estado !== "denegado" || base === "mas-adelante" || base === "listo") return base;
  return accionMatrizDe(sistema, def.id, estado) === "abrir-ajustes" ? "abrir-ajustes" : base;
}

/* ══════════════════════════ Lo guardado ══════════════════════════ */

export interface GuardadoPermisos {
  version: number;
  /** Permisos que la persona ya vio (concedió, negó u omitió): no se vuelven a preguntar solos. */
  vistos: IdPermiso[];
  resultados: Partial<Record<IdPermiso, ResultadoPermiso>>;
  /** Permisos cuyo aviso del sistema ya salió (macOS no lo repite: desde entonces se abre Ajustes). */
  avisos?: IdPermiso[];
}

export const GUARDADO_VACIO: GuardadoPermisos = { version: 0, vistos: [], resultados: {} };

const IDS: readonly string[] = IDS_PERMISO;
const RESULTADOS: readonly string[] = ["concedido", "denegado", "omitido", "no-disponible"];

function listaIds(x: unknown): IdPermiso[] {
  return Array.isArray(x) ? (Array.from(new Set(x.filter((v): v is IdPermiso => typeof v === "string" && IDS.includes(v)))) as IdPermiso[]) : [];
}

/** Normaliza lo guardado; lo ilegible cuenta como «nunca visto». Nunca lanza. */
export function leerGuardadoPermisos(raw: string | null | undefined): GuardadoPermisos {
  if (!raw) return GUARDADO_VACIO;
  try {
    const o: unknown = JSON.parse(raw);
    if (!o || typeof o !== "object") return GUARDADO_VACIO;
    const g = o as { version?: unknown; vistos?: unknown; resultados?: unknown; avisos?: unknown };
    const resultados: GuardadoPermisos["resultados"] = {};
    if (g.resultados && typeof g.resultados === "object") {
      for (const [k, v] of Object.entries(g.resultados as Record<string, unknown>)) {
        if (IDS.includes(k) && typeof v === "string" && RESULTADOS.includes(v)) resultados[k as IdPermiso] = v as ResultadoPermiso;
      }
    }
    const version = typeof g.version === "number" && Number.isFinite(g.version) && g.version >= 0 ? Math.floor(g.version) : 0;
    const avisos = listaIds(g.avisos);
    return avisos.length ? { version, vistos: listaIds(g.vistos), resultados, avisos } : { version, vistos: listaIds(g.vistos), resultados };
  } catch {
    return GUARDADO_VACIO;
  }
}

export function serializarGuardadoPermisos(g: GuardadoPermisos): string {
  return JSON.stringify(g);
}

/** ¿Ya salió el aviso del sistema de `id`? */
export function yaPedido(g: Pick<GuardadoPermisos, "avisos">, id: IdPermiso): boolean {
  return !!g.avisos?.includes(id);
}

/**
 * (PIN0101A) Permisos que Android puede retirar al instalar una versión encima de otra. Medido el 01-01-2027: tras poner
 * la 0.6.1-prueba.95, «Llamadas sobre la pantalla de bloqueo» pasó de concedido a no concedido en dos aparatos.
 */
const PIERDE_AL_ACTUALIZAR: readonly IdPermiso[] = ["llamadas"];

/** ¿Estaba concedido y el sistema lo retiró? Se ofrece otra vez; si la persona lo omite, ya no insiste. Pura. */
export function seRetiro(g: GuardadoPermisos, id: IdPermiso, estado: EstadoSistema | undefined): boolean {
  return PIERDE_AL_ACTUALIZAR.includes(id) && g.resultados[id] === "concedido" && (estado === "no-concedido" || estado === "denegado");
}

/** Anota como concedido lo que el sistema da por concedido, para notar después si lo retira. Devuelve `g` si nada cambia. Pura. */
export function conConcedidos(g: GuardadoPermisos, estados: EstadosSistema): GuardadoPermisos {
  const nuevos = PIERDE_AL_ACTUALIZAR.filter((id) => estados[id] === "concedido" && g.resultados[id] !== "concedido");
  return nuevos.length ? { ...g, resultados: { ...g.resultados, ...Object.fromEntries(nuevos.map((id) => [id, "concedido"])) } } : g;
}

/** Los permisos que se pueden pedir ahora y no están concedidos (todos, o solo los que esa persona no vio). */
export function colaDe(sistema: SistemaAsistente, g: GuardadoPermisos, estados: EstadosSistema = {}, forzar = false): DefPermiso[] {
  const cola = catalogoDe(sistema).filter(
    (d) =>
      d.fase <= FASE_ACTUAL &&
      esAccionable(accionConMatriz(sistema, d, estados[d.id], yaPedido(g, d.id))) &&
      (forzar || !g.vistos.includes(d.id) || seRetiro(g, d.id, estados[d.id])),
  );
  // (PIN1224A) Primero lo que se encadena solo; al final lo que decide la persona, y lo último lo que sale de la ventana.
  const turno = (d: DefPermiso) => (d.como === "guiado" ? 2 : d.decide ? 1 : 0);
  return cola.sort((a, b) => turno(a) - turno(b));
}

/** Los permisos que aún no se le han preguntado en este sistema y que hace falta pedir (en orden). */
export function permisosPendientes(sistema: SistemaAsistente, g: GuardadoPermisos, estados: EstadosSistema = {}): DefPermiso[] {
  return colaDe(sistema, g, estados, false);
}

/** ¿Se abre sola? Solo si hay permisos que esa persona no ha visto y que no están ya concedidos. */
export function debeAbrirseSolo(plataforma: string, g: GuardadoPermisos, estados: EstadosSistema = {}, sesion?: string | null): boolean {
  const s = sistemaDeAsistente(plataforma, sesion);
  return !!s && permisosPendientes(s, g, estados).length > 0;
}

/* ══════════════════════════ Máquina de estados ══════════════════════════ */

export type FaseAsistente = "oculto" | "presentacion" | "pidiendo" | "resumen";

export interface EstadoAsistente {
  fase: FaseAsistente;
  sistema: SistemaAsistente | null;
  /** Todo lo que se enseña (el registro del sistema). */
  lista: DefPermiso[];
  /** Lo que se pide en este recorrido, en orden. */
  cola: DefPermiso[];
  /** Posición del permiso actual en `cola` (== cola.length cuando ya no quedan). */
  indice: number;
  /** El permiso que se ha pedido al sistema y aún no contestó (solo UNO a la vez). */
  esperando: IdPermiso | null;
  resultados: Partial<Record<IdPermiso, ResultadoPermiso>>;
  /** Estado real leído del sistema (se relee al volver a la app). */
  estados: EstadosSistema;
  /** Avisos del sistema ya enseñados (lo guardado + los de este recorrido). */
  avisos: IdPermiso[];
}

export type EventoAsistente =
  | { t: "empezar" }
  /** Pide el actual de la cola o, con `id`, uno concreto de la lista. */
  | { t: "pedir"; id?: IdPermiso }
  | { t: "resultado"; id: IdPermiso; r: ResultadoPermiso }
  | { t: "estados"; estados: EstadosSistema }
  | { t: "omitir" }
  | { t: "omitir-todo" }
  | { t: "cerrar" };

export const ASISTENTE_OCULTO: EstadoAsistente = {
  fase: "oculto",
  sistema: null,
  lista: [],
  cola: [],
  indice: 0,
  esperando: null,
  resultados: {},
  estados: {},
  avisos: [],
};

/**
 * La lista lista para enseñarse. `forzar`: la abrió la persona (Ajustes de la neurona): se enseña siempre, con
 * todo lo pedible aún sin conceder (también lo omitido antes). Sin forzar, solo si hay algo nuevo que pedir.
 */
export function abrirAsistente(
  plataforma: string,
  g: GuardadoPermisos,
  forzar = false,
  estados: EstadosSistema = {},
  sesion?: string | null,
): EstadoAsistente {
  const sistema = sistemaDeAsistente(plataforma, sesion);
  if (!sistema) return ASISTENTE_OCULTO;
  const cola = colaDe(sistema, g, estados, forzar);
  const base = { ...ASISTENTE_OCULTO, sistema, lista: catalogoDe(sistema), cola, estados, avisos: [...(g.avisos ?? [])] };
  if (!cola.length) return forzar ? { ...base, fase: "resumen" } : ASISTENTE_OCULTO;
  // Al repasarla, si solo queda lo guiado no hay nada que encadenar: se enseña la lista, con su botón.
  if (forzar && cola.every((d) => d.como === "guiado")) return { ...base, cola: [], fase: "resumen" };
  return { ...base, fase: "presentacion" };
}

export function permisoActual(e: EstadoAsistente): DefPermiso | null {
  return e.fase === "pidiendo" && e.indice < e.cola.length ? e.cola[e.indice] : null;
}

/** La acción que toca a `d` en este estado. */
export function accionEn(e: EstadoAsistente, d: DefPermiso) {
  return accionConMatriz(e.sistema, d, e.estados[d.id], e.avisos.includes(d.id));
}

/**
 * (PIN1224A) El permiso que la cadena automática puede pedir AHORA, o null si toca esperar: no hay ninguno, el sistema
 * aún no contestó al anterior, o es de los que decide la persona. Pura.
 */
export function siguienteAutomatico(e: EstadoAsistente): DefPermiso | null {
  const d = permisoActual(e);
  return d && !e.esperando && !d.decide && d.como !== "guiado" ? d : null;
}

/** Avanza saltando lo que entretanto quedó concedido (la persona lo dio en Ajustes por su cuenta). */
function avanzar(e: EstadoAsistente, desde: number, resultados: EstadoAsistente["resultados"]): EstadoAsistente {
  let indice = desde;
  const r = { ...resultados };
  while (indice < e.cola.length && e.estados[e.cola[indice].id] === "concedido") {
    r[e.cola[indice].id] = r[e.cola[indice].id] ?? "concedido";
    indice++;
  }
  return indice >= e.cola.length ? { ...e, indice, esperando: null, resultados: r, fase: "resumen" } : { ...e, indice, esperando: null, resultados: r, fase: "pidiendo" };
}

/**
 * PRM1220A · ¿Lo que se espera es un permiso que el sistema nunca confirma? (macOS no deja leer «Acceso total al
 * disco»: se da en Ajustes y la app no se entera). Esa espera no puede bloquear omitir ni cerrar.
 */
export function esperaSinRespuesta(e: EstadoAsistente): boolean {
  if (!e.esperando) return false;
  const d = e.lista.find((x) => x.id === e.esperando);
  return !!d && (d.lectura === "no" || d.como === "panel");
}

/** Deja de esperar; si el sistema no sabe decirlo, cuenta como «omitido» (se retoma desde los ajustes). */
function soltarEspera(e: EstadoAsistente): EstadoAsistente {
  if (!e.esperando) return e;
  const id = e.esperando;
  return { ...e, esperando: null, resultados: { ...e.resultados, [id]: e.resultados[id] ?? "omitido" } };
}

export function reducirAsistente(e: EstadoAsistente, ev: EventoAsistente): EstadoAsistente {
  switch (ev.t) {
    case "empezar":
      return e.fase === "presentacion" ? avanzar({ ...e, fase: "pidiendo" }, e.indice, e.resultados) : e;
    case "pedir": {
      // Un solo aviso del sistema a la vez: mientras haya uno sin contestar, no se pide otro.
      if (e.esperando || e.fase === "oculto" || e.fase === "presentacion") return e;
      const d = ev.id ? e.lista.find((x) => x.id === ev.id) ?? null : permisoActual(e);
      // Lo guiado no se le pide al sistema: la ventana lleva a su sitio.
      if (!d || !esAccionable(accionEn(e, d)) || accionEn(e, d) === "guiar") return e;
      const aviso = d.como === "aviso-y-panel" && accionEn(e, d) === "pedir";
      return { ...e, esperando: d.id, avisos: aviso && !e.avisos.includes(d.id) ? [...e.avisos, d.id] : e.avisos };
    }
    case "resultado": {
      // Solo vale el resultado del permiso que se pidió.
      if (e.esperando !== ev.id) return e;
      const resultados = { ...e.resultados, [ev.id]: ev.r };
      const actual = permisoActual(e);
      // (PIN1224A) Lo que el sistema no deja leer se sabe por lo que contestó al pedirlo.
      const def = e.lista.find((x) => x.id === ev.id);
      const medido = def?.lectura === "no" && (ev.r === "concedido" || ev.r === "denegado");
      const n = medido ? { ...e, estados: { ...e.estados, [ev.id]: ev.r } } : e;
      if (actual && actual.id === ev.id) return avanzar(n, e.indice + 1, resultados);
      return { ...n, esperando: null, resultados };
    }
    case "estados": {
      const n = { ...e, estados: { ...e.estados, ...ev.estados } };
      // Lo que el sistema ya da por concedido no se pide: se salta (sin tocar lo que espera respuesta).
      return n.fase === "pidiendo" && !n.esperando ? avanzar(n, n.indice, n.resultados) : n;
    }
    case "omitir": {
      // No se omite mientras el sistema espera respuesta (la respuesta llegará y se registra), salvo que esa
      // respuesta no pueda llegar nunca (PRM1220A: «Acceso total al disco» dejaba la lista atascada).
      if (e.esperando && !esperaSinRespuesta(e)) return e;
      const d = permisoActual(e);
      const liberado = soltarEspera(e);
      return d ? avanzar(liberado, e.indice + 1, { ...liberado.resultados, [d.id]: liberado.resultados[d.id] ?? "omitido" }) : liberado;
    }
    case "omitir-todo": {
      if (e.fase === "oculto" || e.fase === "resumen" || (e.esperando && !esperaSinRespuesta(e))) return e;
      const liberado = soltarEspera(e);
      const resultados = { ...liberado.resultados };
      for (const d of e.cola.slice(e.indice)) if (!resultados[d.id]) resultados[d.id] = "omitido";
      return { ...liberado, indice: e.cola.length, resultados, fase: "resumen" };
    }
    case "cerrar":
      return e.esperando && !esperaSinRespuesta(e) ? e : { ...soltarEspera(e), fase: "oculto" };
  }
}

/** Lo que se guarda al cerrar: todo lo preguntado (aunque se omitiera) cuenta como visto. */
export function guardadoTras(g: GuardadoPermisos, e: EstadoAsistente): GuardadoPermisos {
  const vistos = new Set<IdPermiso>(g.vistos);
  const resultados = { ...g.resultados };
  for (const d of e.lista) {
    const r = e.resultados[d.id];
    if (r) {
      vistos.add(d.id);
      resultados[d.id] = r;
    }
  }
  const avisos = Array.from(new Set([...(g.avisos ?? []), ...e.avisos]));
  const base = { version: VERSION_ASISTENTE, vistos: Array.from(vistos), resultados };
  return avisos.length ? { ...base, avisos } : base;
}

/** Frase corta del resultado de este recorrido. */
export function textoResultado(r: ResultadoPermiso | undefined, sistema?: SistemaAsistente | null): string {
  switch (r) {
    case "concedido":
      return "Listo";
    case "denegado": {
      const pista = sistema ? PISTA_DENEGADO[MEDIO_DE_MATRIZ[sistema]] : "";
      return pista ? `Denegado: se cambia en Ajustes del sistema. ${pista}` : "Denegado: se cambia en Ajustes del sistema";
    }
    case "omitido":
      return "Omitido por ahora";
    case "no-disponible":
      return "No disponible en este aparato";
    default:
      return "Pendiente";
  }
}
