// Capas de la cuenta (BIB1201B) — registro por cuenta y árbol vivo de cada capa.
// SOLO punteros van a entity_state(user:<uid>, "library-capas"); el contenido se
// lee del `manifiesto.json` de la capa por el transporte de neurona o de Drive.
// Puro: sin red, sin disco, sin Supabase. La E/S la inyecta quien llama.

export const CLAVE_CAPAS = "library-capas";
export const VERSION_REGISTRO = 1;

export type OrigenArchivo = "maggabox" | "drive";
export type InsigniaArchivo = OrigenArchivo | "ambos" | "difiere" | "fuera-de-linea";
export type EstadoDrive = "conectado" | "sin-cuenta" | "sesion-caducada" | "error";

export interface CapaCuenta {
  id: string;
  nombre: string;
  nodo: string;
  rutaRelativa: string;
  driveId: string;
  canal: string;
  /** Ruta que entiende el transporte de neurona (p. ej. `produccion-starseed/manifiesto.json`). */
  manifiesto: string;
  actualizada?: string;
}

export interface RegistroCapas {
  version: number;
  capas: CapaCuenta[];
}

/** Semilla de la cuenta: Producción StarSeed (nodo Maggabox + raíz de Drive). */
export const CAPA_PRODUCCION_STARSEED: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
  manifiesto: "produccion-starseed/manifiesto.json",
};

export interface ArchivoCapa {
  nombre: string;
  ruta: string;
  sha256?: string;
  bytes?: number;
  mtime?: string;
  origen?: OrigenArchivo;
  enlace?: string;
  docId?: string;
}

export interface EtapaCapa { nombre: string; archivos: ArchivoCapa[]; }
export interface ProyectoCapa { nombre: string; etapas: EtapaCapa[]; }
export interface CategoriaCapa { nombre: string; proyectos: ProyectoCapa[]; }

export interface ManifiestoCapa {
  version: string;
  actualizado?: string;
  categorias: CategoriaCapa[];
}

export interface ArchivoFusionado extends ArchivoCapa {
  enMaggabox: boolean;
  enDrive: boolean;
  difiere: boolean;
  insignia: InsigniaArchivo;
}

export interface EtapaFusionada { nombre: string; archivos: ArchivoFusionado[]; }
export interface ProyectoFusionado { nombre: string; etapas: EtapaFusionada[]; }
export interface CategoriaFusionada { nombre: string; proyectos: ProyectoFusionado[]; }
export interface ManifiestoFusionado {
  version: string;
  actualizado?: string;
  categorias: CategoriaFusionada[];
}

const texto = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;

const objeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function registroSemilla(): RegistroCapas {
  return { version: VERSION_REGISTRO, capas: [{ ...CAPA_PRODUCCION_STARSEED }] };
}

export function capaValida(v: unknown): v is CapaCuenta {
  if (!objeto(v)) return false;
  return [v.id, v.nombre, v.nodo, v.rutaRelativa, v.driveId, v.canal, v.manifiesto]
    .every((x) => texto(x) !== undefined);
}

function puntero(v: unknown): CapaCuenta | null {
  if (!capaValida(v)) return null;
  const actualizada = texto(v.actualizada);
  return {
    id: texto(v.id)!, nombre: texto(v.nombre)!, nodo: texto(v.nodo)!,
    rutaRelativa: texto(v.rutaRelativa)!, driveId: texto(v.driveId)!,
    canal: texto(v.canal)!, manifiesto: texto(v.manifiesto)!,
    ...(actualizada ? { actualizada } : {}),
  };
}

/** Tolerante: acepta `{capas:[...]}` o `[...]`, ignora punteros inválidos y garantiza la semilla. */
export function normalizarRegistro(valor: unknown): RegistroCapas {
  const crudo = Array.isArray(valor) ? valor : objeto(valor) && Array.isArray(valor.capas) ? valor.capas : [];
  const porId = new Map<string, CapaCuenta>(registroSemilla().capas.map((c) => [c.id, c]));
  for (const item of crudo) {
    const capa = puntero(item);
    if (capa && capa.id !== CAPA_PRODUCCION_STARSEED.id) porId.set(capa.id, capa);
  }
  return { version: VERSION_REGISTRO, capas: [...porId.values()] };
}

/** Suma (o actualiza) una capa publicada por BIB1201C; no toca las demás. */
export function agregarCapa(registro: RegistroCapas, capaNueva: unknown): RegistroCapas {
  const capa = puntero(capaNueva);
  if (!capa) return registro;
  const porId = new Map(registro.capas.map((c) => [c.id, c]));
  porId.set(capa.id, capa);
  return { version: VERSION_REGISTRO, capas: [...porId.values()] };
}

function unir(...partes: (string | undefined)[]): string {
  return partes.filter((p): p is string => !!p).join("/").replace(/\/{2,}/g, "/").replace(/^\/+|\/+$/g, "");
}

function archivoDe(crudo: unknown, rutaBase = ""): ArchivoCapa | null {
  if (!objeto(crudo)) return null;
  const propia = texto(crudo.ruta) ?? texto(crudo.path);
  const nombre = texto(crudo.nombre) ?? texto(crudo.name) ?? (propia?.split("/").pop() || undefined);
  if (!nombre) return null;
  const ruta = unir(rutaBase, propia ?? nombre);
  const origen = crudo.origen === "maggabox" || crudo.origen === "drive" ? crudo.origen : undefined;
  const bytes = typeof crudo.bytes === "number" ? crudo.bytes
    : typeof crudo.tamano === "number" ? crudo.tamano : undefined;
  const sha256 = texto(crudo.sha256), mtime = texto(crudo.mtime);
  const enlace = texto(crudo.enlace) ?? texto(crudo.url);
  const docId = texto(crudo.docId) ?? texto(crudo.driveId);
  return {
    nombre, ruta: ruta || nombre,
    ...(sha256 ? { sha256 } : {}), ...(bytes !== undefined ? { bytes } : {}),
    ...(mtime ? { mtime } : {}), ...(origen ? { origen } : {}),
    ...(enlace ? { enlace } : {}), ...(docId ? { docId } : {}),
  };
}

function nodos(crudo: unknown, clave: string): unknown[] {
  if (!objeto(crudo)) return [];
  const v = crudo[clave];
  return Array.isArray(v) ? v : [];
}

function nombreDe(crudo: unknown, defecto: string): string {
  return objeto(crudo) ? texto(crudo.nombre) ?? texto(crudo.name) ?? defecto : defecto;
}

function arbolAnidado(data: unknown): CategoriaCapa[] {
  return nodos(data, "categorias").map((c, ci) => {
    const cat = nombreDe(c, `Categoría ${ci + 1}`);
    return {
      nombre: cat,
      proyectos: nodos(c, "proyectos").map((p, pi) => {
        const proy = nombreDe(p, `Proyecto ${pi + 1}`);
        return {
          nombre: proy,
          etapas: nodos(p, "etapas").map((e, ei) => {
            const etapa = nombreDe(e, `Etapa ${ei + 1}`);
            return {
              nombre: etapa,
              archivos: nodos(e, "archivos")
                .map((a) => archivoDe(a, unir(cat, proy, etapa)))
                .filter((a): a is ArchivoCapa => a !== null),
            };
          }),
        };
      }),
    };
  });
}

function arbolPlano(lista: ArchivoCapa[]): CategoriaCapa[] {
  const g = new Map<string, Map<string, Map<string, Map<string, ArchivoCapa>>>>();
  const toma = <K, V>(m: Map<K, V>, k: K, ini: V): V => { if (!m.has(k)) m.set(k, ini); return m.get(k)!; };
  for (const a of lista) {
    const p = a.ruta.split("/").filter(Boolean);
    const cat = p.length >= 4 ? p[0] : "General";
    const proy = p.length >= 4 ? p[1] : "General";
    const etapa = p.length >= 4 ? p[2] : p.length > 1 ? p[0] : "Raíz";
    toma(toma(toma(g, cat, new Map()), proy, new Map()), etapa, new Map()).set(a.ruta, a);
  }
  return [...g.entries()].map(([nombre, proys]) => ({
    nombre,
    proyectos: [...proys.entries()].map(([pn, ets]) => ({
      nombre: pn,
      etapas: [...ets.entries()].map(([en, files]) => ({ nombre: en, archivos: [...files.values()] })),
    })),
  }));
}

/** Acepta el manifiesto anidado (categorías) o plano (`archivos` con ruta). */
export function parsearManifiesto(data: unknown): ManifiestoCapa | null {
  let version = "1";
  let actualizado: string | undefined;
  let categorias: CategoriaCapa[];
  if (Array.isArray(data)) {
    const lista = data.map((a) => archivoDe(a)).filter((a): a is ArchivoCapa => a !== null);
    categorias = arbolPlano(lista);
  } else if (objeto(data)) {
    version = texto(data.version) ?? (typeof data.version === "number" ? String(data.version) : "1");
    actualizado = texto(data.actualizado);
    if (Array.isArray(data.categorias)) categorias = arbolAnidado(data);
    else if (Array.isArray(data.archivos)) {
      const lista = data.archivos.map((a) => archivoDe(a)).filter((a): a is ArchivoCapa => a !== null);
      categorias = arbolPlano(lista);
    } else return null;
  } else return null;
  return { version, ...(actualizado ? { actualizado } : {}), categorias };
}

/** Compatibilidad con la primera versión: ¿es un manifiesto legible? */
export function validarManifiesto(data: unknown): boolean {
  return parsearManifiesto(data) !== null;
}

function indexar(manifiesto: ManifiestoCapa | null): Map<string, ArchivoCapa> {
  const m = new Map<string, ArchivoCapa>();
  if (!manifiesto) return m;
  for (const c of manifiesto.categorias)
    for (const p of c.proyectos)
      for (const e of p.etapas)
        for (const a of e.archivos) m.set(a.ruta, a);
  return m;
}

function difieren(a: ArchivoCapa, b: ArchivoCapa): boolean {
  if (a.sha256 && b.sha256) return a.sha256 !== b.sha256;
  if (a.bytes !== undefined && b.bytes !== undefined) return a.bytes !== b.bytes;
  if (a.mtime && b.mtime) return a.mtime !== b.mtime;
  return false;
}

export function insigniaDe(
  a: Pick<ArchivoFusionado, "enMaggabox" | "enDrive" | "difiere">,
  nodoEnLinea: boolean,
): InsigniaArchivo {
  if (a.enMaggabox && a.enDrive) return a.difiere ? "difiere" : "ambos";
  if (a.enDrive) return "drive";
  if (a.enMaggabox) return nodoEnLinea ? "maggabox" : "fuera-de-linea";
  return "fuera-de-linea";
}

/** Une nodo + Drive por ruta y marca presencia, diferencia e insignia de cada archivo. */
export function fusionarManifiestos(
  nodo: ManifiestoCapa | null,
  drive: ManifiestoCapa | null,
  nodoEnLinea = true,
): ManifiestoFusionado {
  const n = indexar(nodo), d = indexar(drive);
  const archivos: ArchivoFusionado[] = [];
  for (const ruta of new Set([...n.keys(), ...d.keys()])) {
    const a = n.get(ruta), b = d.get(ruta);
    const enMaggabox = !!a, enDrive = !!b;
    const difiere = enMaggabox && enDrive ? difieren(a!, b!) : false;
    archivos.push({
      ...(a ?? b!), ruta, enMaggabox, enDrive, difiere,
      insignia: insigniaDe({ enMaggabox, enDrive, difiere }, nodoEnLinea),
    });
  }
  const actualizado = drive?.actualizado ?? nodo?.actualizado;
  return {
    version: drive?.version ?? nodo?.version ?? "1",
    ...(actualizado ? { actualizado } : {}),
    categorias: arbolPlano(archivos) as CategoriaFusionada[],
  };
}

export interface DisponibilidadFuentes { nodoEnLinea: boolean; drive: EstadoDrive; }

/** Mensajes honestos: nunca una lista vacía fingiendo que no hay nada. */
export function avisosDeFuentes({ nodoEnLinea, drive }: DisponibilidadFuentes): string[] {
  const avisos: string[] = [];
  if (!nodoEnLinea && drive === "conectado") avisos.push("La Maggabox está fuera de línea: se muestra lo que hay en Drive.");
  if (!nodoEnLinea && drive !== "conectado") avisos.push("La Maggabox está fuera de línea y Drive no responde: no hay una fuente viva ahora mismo.");
  if (drive === "sesion-caducada") avisos.push("La sesión de Drive caducó: vuelve a conectar la cuenta para ver sus archivos.");
  if (drive === "sin-cuenta") avisos.push("Drive no está conectado: solo se puede leer el nodo Maggabox.");
  if (drive === "error") avisos.push("Drive devolvió un error al leer la capa; se muestra lo que responda la Maggabox.");
  return avisos;
}

export interface FuentesCapas {
  leerRegistro: () => Promise<unknown>;
  leerManifiestoNodo: (capa: CapaCuenta) => Promise<unknown | null>;
  leerManifiestoDrive: (capa: CapaCuenta) => Promise<unknown | null>;
  nodoEnLinea: boolean;
  drive: EstadoDrive;
}

export interface ArbolCapa { capa: CapaCuenta; manifiesto: ManifiestoFusionado | null; error: string | null; }
export interface ResultadoCapas { registro: RegistroCapas; arboles: ArbolCapa[]; avisos: string[]; }

async function tolerante(fn: () => Promise<unknown | null>): Promise<unknown | null> {
  try { return await fn(); } catch { return null; }
}

function sinArbol(f: FuentesCapas): string {
  if (!f.nodoEnLinea && f.drive !== "conectado") return "Sin fuentes vivas: ni la Maggabox ni Drive respondieron.";
  if (!f.nodoEnLinea) return "La Maggabox está fuera de línea y Drive no devolvió el manifiesto de la capa.";
  if (f.drive !== "conectado") return "Drive no está disponible y la Maggabox no devolvió el manifiesto de la capa.";
  return "La capa todavía no tiene manifiesto.";
}

/** Carga registro y árboles con fuentes inyectadas (la E/S la pone el panel). */
export async function cargarCapasCuenta(fuentes: FuentesCapas): Promise<ResultadoCapas> {
  const crudo = await tolerante(fuentes.leerRegistro);
  const registro = normalizarRegistro(crudo);
  const avisos = avisosDeFuentes({ nodoEnLinea: fuentes.nodoEnLinea, drive: fuentes.drive });
  const arboles = await Promise.all(registro.capas.map(async (capa) => {
    const [nodo, drive] = await Promise.all([
      fuentes.nodoEnLinea ? tolerante(() => fuentes.leerManifiestoNodo(capa)) : Promise.resolve(null),
      fuentes.drive === "conectado" ? tolerante(() => fuentes.leerManifiestoDrive(capa)) : Promise.resolve(null),
    ]);
    const mn = parsearManifiesto(nodo), md = parsearManifiesto(drive);
    const manifiesto = mn || md ? fusionarManifiestos(mn, md, fuentes.nodoEnLinea) : null;
    return { capa, manifiesto, error: manifiesto ? null : sinArbol(fuentes) };
  }));
  return { registro, arboles, avisos };
}
