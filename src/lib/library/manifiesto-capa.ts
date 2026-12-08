export interface PunteroCapa {
  id: string;
  nombre: string;
  nodo?: string;
  rutaNodo?: string;
  driveFolderId?: string;
  canalMetaGenesis?: string;
  ultimaSinc?: string;
  manifiestoUrl?: string;
}

export interface CapaCuenta {
  id: string;
  nombre: string;
  manifiestoUrl: string;
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  ultimaSinc: string;
}

export type EstadoCapa = {
  conectado: boolean;
  fuente: "maggabox" | "drive" | "ambas" | "difiere";
  manifiesto?: ManifiestoCapa;
  error?: string;
  ultimaActualizacion?: string;
};

export interface ManifiestoCapa {
  version?: number;
  generado?: string;
  categorias: CategoriaManifiesto[];
}

export interface CategoriaManifiesto {
  nombre: string;
  proyectos: ProyectoManifiesto[];
}

export interface ProyectoManifiesto {
  nombre: string;
  etapas?: EtapaManifiesto[];
  archivos?: ArchivoManifiesto[];
}

export interface EtapaManifiesto {
  nombre: string;
  archivos: ArchivoManifiesto[];
}

export interface ArchivoManifiesto {
  ruta: string;
  nombre: string;
  tamano?: number;
  sha256?: string;
  origen?: "maggabox" | "drive";
  url?: string;
}

export interface ResultadoManifiesto {
  ok: boolean;
  manifiesto?: ManifiestoCapa;
  error?: string;
}

export interface EstadoConexionCapa {
  nodoEnLinea: boolean;
  driveConectado: boolean;
  errorNodo?: string;
  errorDrive?: string;
}

export function obtenerEstadoOrigen(puntero: PunteroCapa): "maggabox" | "drive" | "ambas" | "difiere" {
  if (puntero.nodo && puntero.driveFolderId) return "ambas";
  if (puntero.nodo) return "maggabox";
  if (puntero.driveFolderId) return "drive";
  return "difiere";
}

export function fusionarManifiestos(base: ManifiestoCapa, actual: ManifiestoCapa, nodoId: string): ManifiestoCapa {
  const proyectosMap = new Map<string, ProyectoManifiesto>();

  for (const p of base.categorias.flatMap((c) => c.proyectos)) {
    proyectosMap.set(p.nombre, { ...p });
  }

  for (const cat of actual.categorias) {
    if (!proyectosMap.has(cat.nombre)) {
      proyectosMap.set(cat.nombre, {
        nombre: cat.nombre,
        etapas: cat.proyectos.map((p) => ({ nombre: p.nombre, archivos: p.archivos ?? [] })),
        archivos: cat.proyectos.flatMap((p) => p.archivos ?? []),
      });
    }
  }

  const categorias: CategoriaManifiesto[] = Array.from(proyectosMap.values()).map((p) => ({
    nombre: p.nombre,
    proyectos: p.etapas ?? [],
  }));

  return { version: actual.version ?? base.version, generado: actual.generado ?? base.generado, categorias };
}

export async function validarManifiestoCapa(datos: unknown): Promise<{ valido: boolean; errores: string[] }> {
  return validarManifiestoEstricto(datos);
}

export function escalaIdentidad(tipo: "maggabox" | "drive" | "ambas" | "difiere"): string {
  if (tipo === "maggabox") return "Maggabox · en línea";
  if (tipo === "drive") return "Drive · sincronizado";
  if (tipo === "ambas") return "Maggabox · Drive · en línea";
  if (tipo === "difiere") return "sin conexión";
  return "sin conexión";
}

export function obtenerIconoSegunEstado(conectado: boolean, error?: string): string {
  if (error) return "❌";
  if (conectado) return "✅";
  return "⏳";
}

export async function leerManifiestoCapaDesdeUrl(url: string): Promise<ResultadoManifiesto> {
  try {
    const respuesta = await fetch(url, { cache: "no-store" });
    if (!respuesta.ok) {
      return { ok: false, error: `Error HTTP ${respuesta.status}` };
    }
    const datos = await respuesta.json();
    const validado = validarManifiestoEstricto(datos);
    if (!validado.valido) {
      return { ok: false, error: validado.errores?.join(", ") ?? "Manifiesto inválido" };
    }
    return { ok: true, manifiesto: datos as ManifiestoCapa };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message ?? "Error de red" };
  }
}

interface ValidacionResultado {
  valido: boolean;
  errores: string[];
}

function validarManifiestoEstricto(datos: unknown): ValidacionResultado {
  const errores: string[] = [];

  if (!datos || typeof datos !== "object") {
    return { valido: false, errores: ["El manifiesto debe ser un objeto"] };
  }

  const m = datos as Record<string, unknown>;

  const camposProhibidos: readonly string[] = ["token", "secretKey", "apiKey", "password", "clavePrivada"];
  for (const campo of camposProhibidos) {
    if (campo in m) {
      errores.push(`campo prohibido: ${campo}`);
    }
  }

  if (!Array.isArray(m.categorias)) {
    errores.push("categorias debe ser un array");
  } else if (m.categorias.length === 0) {
    errores.push("categorias no puede estar vacía");
  } else {
    for (let i = 0; i < m.categorias.length; i++) {
      const cat = m.categorias[i];
      if (!cat || typeof cat !== "object") {
        errores.push(`Categoría ${i}: debe ser un objeto`);
        continue;
      }
      const c = cat as Record<string, unknown>;
      if (typeof c.nombre !== "string" || !c.nombre.trim()) {
        errores.push(`Categoría ${i}: nombre requerido`);
      }
      if (!Array.isArray(c.proyectos)) {
        errores.push(`Categoría ${i}: proyectos debe ser un array`);
      } else {
        for (let j = 0; j < c.proyectos.length; j++) {
          const p = c.proyectos[j] as Record<string, unknown>;
          if (!p || typeof p !== "object" || typeof p.nombre !== "string" || !p.nombre.trim()) {
            errores.push(`Proyecto ${j}: nombre requerido`);
          } else {
            if (p.archivos && Array.isArray(p.archivos)) {
              for (let k = 0; k < p.archivos.length; k++) {
                const f = p.archivos[k] as Record<string, unknown>;
                if (!f || typeof f !== "string" && (typeof f.ruta !== "string" || !f.ruta.trim() || typeof f.nombre !== "string" || !f.nombre.trim())) {
                  errores.push(`Archivo ${k}: ruta y nombre requeridos`);
                }
              }
            }
          }
        }
      }
    }
  }

  return { valido: errores.length === 0, errores };
}

export async function obtenerEstadoCapa(puntero: PunteroCapa, estadoConexion: EstadoConexionCapa): Promise<EstadoCapa> {
  const fuente = obtenerEstadoOrigen(puntero);
  const conectadoNodo = puntero.nodo ? estadoConexion.nodoEnLinea : false;
  const conectadoDrive = puntero.driveFolderId ? estadoConexion.driveConectado : false;

  let conectado = false;
  if (fuente === "ambas") {
    conectado = conectadoNodo && conectadoDrive;
  } else if (fuente === "maggabox") {
    conectado = conectadoNodo;
  } else if (fuente === "drive") {
    conectado = conectadoDrive;
  }

  let manifiesto: ManifiestoCapa | undefined;
  let error: string | undefined;

  if (conectado && puntero.manifiestoUrl) {
    const resultado = await leerManifiestoCapaDesdeUrl(puntero.manifiestoUrl);
    if (resultado.ok && resultado.manifiesto) {
      manifiesto = resultado.manifiesto;
    } else {
      error = resultado.error;
    }
  } else if (!conectado) {
    if (!estadoConexion.nodoEnLinea && puntero.nodo) error = "Nodo fuera de línea";
    if (!estadoConexion.driveConectado && puntero.driveFolderId) error = "Sesión de Drive caducada";
  }

  return {
    conectado,
    fuente,
    manifiesto,
    error,
    ultimaActualizacion: puntero.ultimaSinc,
  };
}

export function esArchivoManifiesto(obj: unknown): obj is ArchivoManifiesto {
  if (!obj || typeof obj !== "object") return false;
  const a = obj as ArchivoManifiesto;
  return typeof a.ruta === "string" && typeof a.nombre === "string";
}