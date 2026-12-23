/**
 * Sesión del protocolo de control directo: prueba de propietario, reconexión y cola (FFP1222B).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `owner_proof` (server), `ReconnectPolicy` y `SeenCommands` (app).
 *
 * Los dos lados demuestran que tienen la clave sin enviarla; cada mensaje va firmado con la sesión, el
 * sentido, los dos retos de la conexión y su número. Aquí nada se ejecuta: `alPedir` es quien pasa
 * por la compuerta y la sesión de siempre. El mensaje es JSON opaco: su contrato se valida fuera.
 */
export const ESPERAS_RECONEXION_MS: readonly number[] = [500, 1000, 2000, 4000, 8000];
export const CADUCIDAD_ORDEN_MS = 10_000;
export const ESPERA_PRUEBA_MS = 10_000;
const MAX_PENDIENTES = 256, MAX_VISTAS = 512, MAX_RETOS = 256, MAX_MENSAJE = 1_048_576, MAX_TEXTO = 8 * MAX_MENSAJE;

export type RolSesion = "controlador" | "receptor";
export type EstadoSesion = "cerrada" | "conectando" | "comprobando" | "lista" | "reintentando" | "fallida";
export type MotivoRechazo = "ilegible" | "otra_sesion" | "sin_prueba" | "prueba_invalida" | "firma_invalida" | "repetido";
export type MotivoParada = "detener" | "emergencia";
/** `sin_respuesta`: no se sabe si llegó a hacerse; nunca se da por hecha. */
export interface ResultadoPeticion { estado: "hecha" | "error" | "caducada" | "detenida" | "sin_respuesta"; valor?: unknown; motivo?: string }
export interface Enlace { enviar(texto: string): void; cerrar(): void }
export interface ManejadoresEnlace { alAbrir(): void; alMensaje(texto: string): void; alCerrar(): void }
/** Cada llamada abre una conexión nueva; sus manejadores solo valen para ella. */
export interface TransporteSesion { conectar(m: ManejadoresEnlace): Enlace }
export interface RelojSesion { ahora(): number; esperar(fn: () => void, ms: number): () => void }
export interface OpcionesSesionProtocolo {
  rol: RolSesion;
  sesion: string;
  transporte: TransporteSesion;
  /** Secreto compartido de la cuenta (32 bytes o más). Nunca viaja. */
  clave: string;
  reloj?: RelojSesion;
  aleatorio?: (bytes: number) => Uint8Array;
  /** Lo que este lado sabe hacer y su plataforma: viaja firmado con la prueba. */
  capacidades?: Record<string, unknown>;
  /** Solo receptor. De una en una; `corte` se activa al detener. */
  alPedir?: (mensaje: unknown, corte: AbortSignal) => unknown;
  alDetener?: (motivo: MotivoParada) => void;
  alCambiar?: (estado: EstadoSesion) => void;
  alRechazar?: (motivo: MotivoRechazo) => void;
}
export interface SesionProtocolo {
  readonly estado: EstadoSesion;
  /** Capacidades comprobadas del otro lado; `null` si ahora no hay conexión comprobada. */
  readonly capacidadesDelOtro: Record<string, unknown> | null;
  conectar(): void;
  /** `escribe: false` solo si la orden no pulsa, no escribe ni cambia nada. */
  pedir(mensaje: unknown, opciones?: { escribe?: boolean }): Promise<ResultadoPeticion>;
  /** Descarta lo pendiente y sale primero. `true` solo cuando el receptor confirma que paró. */
  detener(motivo?: MotivoParada): Promise<boolean>;
  cerrar(): void;
}

type Peticion = { k: "peticion"; id: string; mensaje: unknown; escribe: boolean; edad: number | null };
type Cuerpo = Peticion | ({ k: "resultado"; id: string } & ResultadoPeticion) | { k: "parada"; id: string; motivo: MotivoParada } | { k: "parada_ok"; id: string };
type Trama = Record<string, unknown>;

const enc = new TextEncoder();
const aHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const deHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
const esHex = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const objeto = (v: unknown): Trama | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Trama) : null);
const leerJson = (t: unknown): Trama | null => { try { return typeof t === "string" ? objeto(JSON.parse(t)) : null; } catch { return null; } };
/** Lo que no se puede escribir en JSON o pasa del tope no sale: dejaría la petición esperando siempre. */
const cabe = (v: unknown) => { try { return (JSON.stringify(v) ?? "").length <= MAX_MENSAJE; } catch { return false; } };
const RELOJ: RelojSesion = { ahora: () => Date.now(), esperar: (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); } };

export function crearSesionProtocolo(o: OpcionesSesionProtocolo): SesionProtocolo {
  if (enc.encode(o.clave).length < 32) throw new Error("La clave de la sesión debe tener al menos 32 bytes");
  const reloj = o.reloj ?? RELOJ;
  const aleatorio = o.aleatorio ?? ((n: number) => crypto.getRandomValues(new Uint8Array(n)));
  const otro: RolSesion = o.rol === "controlador" ? "receptor" : "controlador";
  const clave = crypto.subtle.importKey("raw", enc.encode(o.clave), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const misCapacidades = JSON.stringify(o.capacidades ?? {});

  let estado: EstadoSesion = "cerrada", generacion = 0, intento = 0, listaDesde = 0;
  let enlace: Enlace | null = null, cancelarEspera = () => {}, entrada = Promise.resolve();
  let miReto = "", suReto = "", enviados = 0, recibidos = 0, firmando = false;
  let suyas: Record<string, unknown> | null = null;
  let retosUsados = new Set<string>(), retosContestados = new Set<string>();
  let salida: Cuerpo[] = [];
  const pendientes = new Map<string, { p: Peticion; creada: number; fin: (r: ResultadoPeticion) => void }>();
  let parada: { id: string; motivo: MotivoParada; fin: Array<(ok: boolean) => void> } | null = null;
  // Receptor: lo ya recibido (null = sin terminar), para no hacer dos veces la misma petición.
  const vistas = new Map<string, ResultadoPeticion | null>();
  let porHacer: Array<Peticion & { recibida: number }> = [], ocupado = false, corte: AbortController | null = null;

  const cambiar = (e: EstadoSesion) => { if (e !== estado) { estado = e; o.alCambiar?.(e); } };
  const rechazar = (m: MotivoRechazo) => o.alRechazar?.(m);
  const firmable = (clase: string, rol: RolSesion, suyo: string, ...resto: unknown[]) =>
    enc.encode(JSON.stringify(["starseed.control-directo.v1", clase, rol, o.sesion, ...(o.rol === "controlador" ? [miReto, suyo] : [suyo, miReto]), ...resto]));
  const firmar = async (datos: Uint8Array<ArrayBuffer>) => aHex(new Uint8Array(await crypto.subtle.sign("HMAC", await clave, datos)));
  const verificar = async (firma: unknown, datos: Uint8Array<ArrayBuffer>) => esHex(firma) && crypto.subtle.verify("HMAC", await clave, deHex(firma), datos);
  const mandar = (t: Trama) => { const g = generacion; try { enlace?.enviar(JSON.stringify({ ...t, sesion: o.sesion })); } catch { caida(g); } };

  /** Receptor: lo que no empezó se olvida; volverá con su id y su edad si el controlador aún lo quiere. */
  function olvidarCola() { for (const p of porHacer) vistas.delete(p.id); porHacer = []; }
  function soltar() {
    const viejo = enlace;
    generacion++; enlace = null; suyas = null; salida = []; cancelarEspera(); cancelarEspera = () => {};
    olvidarCola();
    try { viejo?.cerrar(); } catch { /* ya estaba cerrado */ }
  }
  function rendirse(motivo: string) {
    for (const x of pendientes.values()) x.fin({ estado: "sin_respuesta", motivo });
    pendientes.clear();
  }
  function caida(g: number) {
    if (g !== generacion) return;
    soltar();
    const ms = ESPERAS_RECONEXION_MS[intento++];
    if (ms === undefined) { rendirse("No se pudo recuperar la conexión"); return cambiar("fallida"); }
    cancelarEspera = reloj.esperar(abrir, ms);
    cambiar("reintentando");
  }
  function abrir() {
    const g = ++generacion;
    miReto = aHex(aleatorio(32)); suReto = ""; entrada = Promise.resolve();
    retosUsados = new Set(); retosContestados = new Set();
    cancelarEspera = reloj.esperar(() => caida(g), ESPERA_PRUEBA_MS);
    cambiar("conectando");
    let abierto = false;
    const alAbrir = () => {
      if (g !== generacion || !enlace) { abierto = true; return; }
      cambiar("comprobando"); mandar({ t: "reto", reto: miReto });
    };
    try {
      const nuevo = o.transporte.conectar({
        alAbrir, alCerrar: () => caida(g),
        alMensaje: (texto) => { entrada = entrada.then(() => (g === generacion ? recibir(g, texto) : undefined)).catch(() => rechazar("ilegible")); },
      });
      if (g !== generacion) return nuevo.cerrar();
      enlace = nuevo;
      if (abierto) alAbrir(); // el transporte abrió antes de devolver el enlace
    } catch { caida(g); }
  }

  async function probar(g: number, reto: string) {
    if (retosContestados.has(reto)) return;
    const firma = await firmar(firmable("prueba", o.rol, reto, misCapacidades));
    if (g !== generacion) return;
    if (retosContestados.size >= MAX_RETOS) retosContestados.clear();
    retosContestados.add(reto);
    mandar({ t: "prueba", reto: miReto, capacidades: misCapacidades, firma });
  }
  async function recibir(g: number, texto: string) {
    const t = texto.length <= MAX_TEXTO ? leerJson(texto) : null;
    if (!t) return rechazar("ilegible");
    if (t.sesion !== o.sesion) return rechazar("otra_sesion");
    if (t.t === "reto" && esHex(t.reto)) return probar(g, t.reto);
    if (t.t === "prueba") {
      // Una prueba vale una sola vez: repetirla no reinicia la numeración.
      const buena = esHex(t.reto) && !retosUsados.has(t.reto) && await verificar(t.firma, firmable("prueba", otro, t.reto, t.capacidades));
      if (g !== generacion) return;
      if (!buena) return rechazar("prueba_invalida");
      const reto = t.reto as string;
      retosUsados.add(reto);
      await probar(g, reto);
      if (g === generacion) quedarLista(reto, leerJson(t.capacidades) ?? {});
      return;
    }
    if (t.t !== "datos") return rechazar("ilegible");
    if (estado !== "lista") return rechazar("sin_prueba");
    const buena = await verificar(t.firma, firmable("datos", otro, suReto, t.n, t.cuerpo));
    if (g !== generacion) return;
    if (!buena) return rechazar("firma_invalida");
    if (!Number.isSafeInteger(t.n) || (t.n as number) <= recibidos) return rechazar("repetido");
    recibidos = t.n as number;
    const c = leerJson(t.cuerpo) as Cuerpo | null;
    if (!c || typeof c.id !== "string") return rechazar("ilegible");
    atender(c);
  }
  function quedarLista(reto: string, capacidades: Record<string, unknown>) {
    suReto = reto; suyas = capacidades; enviados = 0; recibidos = 0; intento = 0; listaDesde = reloj.ahora();
    cancelarEspera(); cancelarEspera = () => {}; olvidarCola();
    // La parada va delante; después, lo que quedó sin respuesta, con su mismo id.
    salida = [...(parada ? [{ k: "parada", id: parada.id, motivo: parada.motivo } as const] : []), ...[...pendientes.values()].map((x) => x.p)];
    cambiar("lista");
    void vaciar();
  }

  const sigueEnPie = (c: Cuerpo) => c.k !== "peticion" || pendientes.has(c.id);
  async function vaciar() {
    if (firmando) return;
    firmando = true;
    try {
      while (estado === "lista" && salida.length) {
        const c = salida.shift() as Cuerpo, g = generacion, reto = suReto, n = ++enviados;
        const x = c.k === "peticion" ? pendientes.get(c.id) : undefined;
        // La edad la mide quien pidió: los relojes de dos aparatos no coinciden.
        const cuerpo = JSON.stringify(x && x.creada < listaDesde ? { ...c, edad: Math.max(0, reloj.ahora() - x.creada) } : c);
        const firma = await firmar(firmable("datos", o.rol, reto, n, cuerpo));
        if (g === generacion && reto === suReto && sigueEnPie(c)) mandar({ t: "datos", n, cuerpo, firma });
      }
    } finally { firmando = false; }
  }
  const encolar = (c: Cuerpo) => { if (estado === "lista") { salida.push(c); void vaciar(); } };

  function atender(c: Cuerpo) {
    if (o.rol === "controlador") {
      if (c.k === "resultado") {
        const x = pendientes.get(c.id);
        pendientes.delete(c.id);
        x?.fin({ estado: c.estado, valor: c.valor, motivo: c.motivo });
      } else if (c.k === "parada_ok" && parada?.id === c.id) {
        const { fin } = parada; parada = null; fin.forEach((f) => f(true));
      }
      return;
    }
    if (c.k === "parada") {
      if (!vistas.has(c.id)) {
        recordar(c.id, { estado: "hecha" });
        const quitadas = porHacer; porHacer = [];
        corte?.abort();
        for (const p of quitadas) terminar(p.id, { estado: "detenida" });
        try { o.alDetener?.(c.motivo); } catch { /* el corte ya se dio */ }
      }
      salida.unshift({ k: "parada_ok", id: c.id });
      void vaciar();
    } else if (c.k === "peticion") {
      const previo = vistas.get(c.id);
      if (previo) return encolar({ k: "resultado", id: c.id, ...previo });
      if (previo === null) return; // sigue en marcha: contestará al acabar
      recordar(c.id, null);
      porHacer.push({ ...c, escribe: c.escribe !== false, recibida: reloj.ahora() });
      void ejecutar();
    }
  }
  function recordar(id: string, r: ResultadoPeticion | null) {
    vistas.set(id, r);
    if (vistas.size > MAX_VISTAS) for (const [k, v] of vistas) if (v) { vistas.delete(k); break; }
  }
  function terminar(id: string, r: ResultadoPeticion) { recordar(id, r); encolar({ k: "resultado", id, ...r }); }
  async function ejecutar() {
    if (ocupado) return;
    ocupado = true;
    for (let p = porHacer.shift(); p; p = porHacer.shift()) {
      // `edad` solo viene en lo que esperó a una reconexión; se le suma lo que esperó aquí.
      const edad = typeof p.edad === "number" ? p.edad + reloj.ahora() - p.recibida : 0;
      if (p.escribe && edad > CADUCIDAD_ORDEN_MS) { terminar(p.id, { estado: "caducada", motivo: "La orden esperó demasiado y no se hizo" }); continue; }
      const mio = (corte = new AbortController());
      let r: ResultadoPeticion;
      try {
        if (!o.alPedir) throw new Error("Este lado no atiende órdenes");
        r = { estado: "hecha", valor: await o.alPedir(p.mensaje, mio.signal) };
        if (!cabe(r.valor)) r = { estado: "hecha", motivo: "La respuesta no se pudo enviar" };
      } catch (e) { r = { estado: "error", motivo: (e instanceof Error ? e.message : String(e)).slice(0, 300) }; }
      corte = null;
      terminar(p.id, mio.signal.aborted ? { estado: "detenida" } : r);
    }
    ocupado = false;
  }

  const conectar = () => { if (estado === "cerrada" || estado === "fallida") { intento = 0; abrir(); } };
  return {
    get estado() { return estado; },
    get capacidadesDelOtro() { return estado === "lista" ? suyas : null; },
    conectar,
    pedir(mensaje, { escribe = true } = {}) {
      const no = (motivo: string) => Promise.resolve<ResultadoPeticion>({ estado: "error", motivo });
      if (o.rol !== "controlador") return no("Este lado solo atiende órdenes");
      if (estado === "cerrada" || estado === "fallida") return no("No hay conexión");
      if (!cabe(mensaje)) return no("El mensaje no se puede enviar: es demasiado grande o no es válido");
      if (pendientes.size >= MAX_PENDIENTES) return no("Hay demasiadas órdenes en espera");
      const p: Peticion = { k: "peticion", id: aHex(aleatorio(16)), mensaje, escribe, edad: null };
      return new Promise((fin) => { pendientes.set(p.id, { p, creada: reloj.ahora(), fin }); encolar(p); });
    },
    detener(motivo = "detener") {
      if (o.rol !== "controlador") return Promise.resolve(false);
      for (const x of pendientes.values()) x.fin({ estado: "detenida" });
      pendientes.clear();
      return new Promise((fin) => {
        // Si otra parada espera respuesta, la nueva la sustituye y contesta por las dos.
        parada = { id: aHex(aleatorio(16)), motivo: parada?.motivo === "emergencia" ? "emergencia" : motivo, fin: [...(parada?.fin ?? []), fin] };
        if (estado === "lista") { salida = [{ k: "parada", id: parada.id, motivo: parada.motivo }]; void vaciar(); } else conectar();
      });
    },
    cerrar() {
      soltar(); rendirse("La sesión se cerró"); corte?.abort();
      parada?.fin.forEach((f) => f(false)); parada = null;
      cambiar("cerrada");
    },
  };
}
