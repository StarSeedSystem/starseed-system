export type DestinoTelepatia = { tipo: string; id: string };
export type AlcanceTelepatia = {
  completo: boolean;
  memorias?: readonly string[];
  archivos?: readonly string[];
  carpetas?: readonly string[];
  configuraciones?: readonly string[];
};
export type VinculoTelepatico = {
  id?: string;
  destino: DestinoTelepatia;
  alcance: AlcanceTelepatia;
  configuraciones?: Record<string, unknown>;
  fechaCreacion?: string;
  fechaCaducidad?: string;
  creadoEn?: string;
  expiraEn?: string | null;
  ultimaSync?: string | null;
  direccion?: "enviar" | "recibir" | "ambas";
  acceso?: "leer" | "escribir";
  auto?: boolean;
  estado?: "activo" | "pausado" | "pendiente";
};
export const CONFIGURACIONES_TELEPATIA = ['servers','runtimes','skills','storage','apps','moa','channels','conectores','includes.personalities'] as const;

export function validarVinculo(v: unknown): { ok: true; vinculo: VinculoTelepatico } | { ok: false; motivo: string } {
  if (v === null || typeof v !== 'object') return { ok: false, motivo: 'Vinculo no es un objeto' };
  const vinculo = v as VinculoTelepatico;
  if (!vinculo.destino || typeof vinculo.destino !== 'object') return { ok: false, motivo: 'Destino inválido' };
  if (typeof vinculo.destino.tipo !== 'string' || !vinculo.destino.tipo.trim()) return { ok: false, motivo: 'Destino.tipo debe ser una cadena no vacía' };
  if (typeof vinculo.destino.id !== 'string' || !vinculo.destino.id.trim()) return { ok: false, motivo: 'Destino.id debe ser una cadena no vacía' };
  const alcance = vinculo.alcance;
  if (!alcance || typeof alcance !== 'object') return { ok: false, motivo: 'Alcance inválido' };
  if (typeof alcance.completo !== 'boolean') return { ok: false, motivo: 'Alcance.completo debe ser un boolean' };
  if (alcance.archivos && !Array.isArray(alcance.archivos)) return { ok: false, motivo: 'Alcance.archivos debe ser un array si está presente' };
  if (alcance.configuraciones && !Array.isArray(alcance.configuraciones)) return { ok: false, motivo: 'Alcance.configuraciones debe ser un array si está presente' };
  if (alcance.carpetas && !Array.isArray(alcance.carpetas)) return { ok: false, motivo: 'Alcance.carpetas debe ser un array si está presente' };
  if (alcance.memorias && !Array.isArray(alcance.memorias)) return { ok: false, motivo: 'Alcance.memorias debe ser un array si está presente' };
  const tieneArchivos = alcance.archivos && alcance.archivos.length > 0;
  const tieneMemorias = alcance.memorias && alcance.memorias.length > 0;
  const tieneConfiguraciones = alcance.configuraciones && alcance.configuraciones.length > 0;
  const tieneCarpetas = alcance.carpetas && alcance.carpetas.length > 0;
  if (!alcance.completo && !tieneArchivos && !tieneMemorias && !tieneConfiguraciones && !tieneCarpetas) return { ok: false, motivo: 'Alcance no completo debe especificar archivos, configuraciones, carpetas o memorias' };
  if (alcance.configuraciones) {
    for (const config of alcance.configuraciones) {
      if (typeof config !== 'string' || !CONFIGURACIONES_TELEPATIA.includes(config as any)) return { ok: false, motivo: `Configuración no válida: ${config}` };
    }
  }
  if (alcance.memorias) {
    for (const mem of alcance.memorias) {
      if (typeof mem !== 'string') return { ok: false, motivo: 'Memorias deben ser strings' };
    }
  }
  if (vinculo.configuraciones !== undefined && (typeof vinculo.configuraciones !== 'object' || vinculo.configuraciones === null)) return { ok: false, motivo: 'Configuraciones debe ser un objeto' };
  if (vinculo.configuraciones) {
    for (const key in vinculo.configuraciones) {
      if (!CONFIGURACIONES_TELEPATIA.includes(key as any)) return { ok: false, motivo: `Clave de configuración no válida: ${key}` };
    }
  }
  const esISO = (fecha: string | undefined | null) => !fecha || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(.\d{3})?Z$/.test(fecha);
  if (vinculo.fechaCreacion && !esISO(vinculo.fechaCreacion)) return { ok: false, motivo: 'Fecha de creación debe ser una cadena ISO válida' };
  if (!vinculo.fechaCaducidad || !esISO(vinculo.fechaCaducidad)) return { ok: false, motivo: 'Fecha de caducidad debe ser una cadena ISO válida' };
  return { ok: true, vinculo: vinculo as VinculoTelepatico };
}

export function normalizarVinculos(config: Record<string, unknown> | null | undefined): VinculoTelepatico[] {
  if (!config || typeof config !== 'object' || !('telepatia' in config)) return [];
  const telepatiaConfig = config.telepatia;
  if (!Array.isArray(telepatiaConfig)) return [];
  const vinculos: VinculoTelepatico[] = [];
  for (const item of telepatiaConfig) {
    const validacion = validarVinculo(item);
    if (validacion.ok) vinculos.push(validacion.vinculo);
  }
  return vinculos;
}

export function conVinculo(config: Record<string, unknown>, v: VinculoTelepatico): Record<string, unknown> {
  const nuevos = { ...config };
  let telepatiaArray = nuevos.telepatia as unknown[] | undefined;
  if (!Array.isArray(telepatiaArray)) telepatiaArray = [];
  else telepatiaArray = [...telepatiaArray];
  telepatiaArray = telepatiaArray.filter(item => !((item as VinculoTelepatico).destino?.id === v.destino?.id));
  telepatiaArray.push(v);
  nuevos.telepatia = telepatiaArray;
  return nuevos;
}

export function sinVinculo(config: Record<string, unknown>, id: string): Record<string, unknown> {
  if (!config || typeof config !== 'object' || !('telepatia' in config)) return { ...config };
  const nuevos = { ...config };
  let telepatiaArray = nuevos.telepatia as unknown[] | undefined;
  if (!Array.isArray(telepatiaArray)) return nuevos;
  telepatiaArray = [...telepatiaArray];
  nuevos.telepatia = telepatiaArray.filter(item => !((item as VinculoTelepatico).destino?.id === id));
  return nuevos;
}

export function estaCaducado(v: VinculoTelepatico, ahora: number): boolean {
  const fecha = v.expiraEn && v.expiraEn !== null ? v.expiraEn : v.fechaCaducidad;
  if (!fecha) return false;
  return ahora > new Date(fecha).getTime();
}

export function planSincronizacion(
  v: VinculoTelepatico,
  origen: { archivos: Array<{ name: string; content: string; updated_at?: string | null }>; prefs: Record<string, unknown> },
  destino: { archivos: Array<{ name: string; content: string; updated_at?: string | null }>; prefs: Record<string, unknown> }
): Array<{ tipo: 'archivo' | 'config' | 'carpeta'; nombre: string; de: 'origen' | 'destino'; a: 'origen' | 'destino' }> {
  if (estaCaducado(v, Date.now())) return [];
  const operaciones: Array<{ tipo: 'archivo' | 'config' | 'carpeta'; nombre: string; de: 'origen' | 'destino'; a: 'origen' | 'destino' }> = [];
  const alcanceParcial = v.alcance.completo ? undefined : v.alcance;
  const memorias: readonly string[] = alcanceParcial?.memorias ?? [];
  const archivos: readonly string[] = alcanceParcial?.archivos ?? [];
  const archivosASincronizar: readonly string[] = v.alcance.completo
    ? (() => {
        const allNames = [...origen.archivos.map(f => f.name), ...destino.archivos.map(f => f.name), ...memorias];
        return allNames.filter((name, index) => allNames.indexOf(name) === index);
      })()
    : [...memorias.filter(Boolean), ...archivos.filter(Boolean)];
  const configuracionesASincronizar: readonly string[] = v.alcance.completo
    ? CONFIGURACIONES_TELEPATIA
    : alcanceParcial?.configuraciones || [];
  const carpetasASincronizar: readonly string[] = v.alcance.completo
    ? []
    : alcanceParcial?.carpetas || [];
  for (const nombre of archivosASincronizar) {
    const origenArchivo = origen.archivos.find(f => f.name === nombre);
    const destinoArchivo = destino.archivos.find(f => f.name === nombre);
    if (!origenArchivo && !destinoArchivo) continue;
    let de: 'origen' | 'destino', a: 'origen' | 'destino';
    if (!origenArchivo) { de = 'destino'; a = 'origen'; }
    else if (!destinoArchivo) { de = 'origen'; a = 'destino'; }
    else {
      const origenActualizado = origenArchivo.updated_at ? new Date(origenArchivo.updated_at).getTime() : 0;
      const destinoActualizado = destinoArchivo.updated_at ? new Date(destinoArchivo.updated_at).getTime() : 0;
      if (origenActualizado > destinoActualizado) { de = 'origen'; a = 'destino'; }
      else if (destinoActualizado > origenActualizado) { de = 'destino'; a = 'origen'; }
      else continue;
    }
    operaciones.push({ tipo: 'archivo', nombre, de, a });
  }
  for (const nombre of configuracionesASincronizar) {
    const enOrigen = Object.prototype.hasOwnProperty.call(origen.prefs, nombre);
    const enDestino = Object.prototype.hasOwnProperty.call(destino.prefs, nombre);
    if (!enOrigen && !enDestino) continue;
    let de: 'origen' | 'destino', a: 'origen' | 'destino';
    if (!enOrigen) { de = 'destino'; a = 'origen'; }
    else if (!enDestino) { de = 'origen'; a = 'destino'; }
    else continue;
    operaciones.push({ tipo: 'config', nombre, de, a });
  }
  for (const nombre of carpetasASincronizar) {
    continue;
  }
  return operaciones;
}

export interface EntidadTelepatia {
  id: string;
  tipo: string;
  nombre: string;
}

function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "sin medida";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "sin medida";
  return new Date(t).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });
}

export function destinoEnPalabras(
  v: VinculoTelepatico,
  cerebros: Array<{ id: string; name: string }> = [],
  entidades: EntidadTelepatia[] = [],
): string {
  const destino = v.destino;
  if (destino.tipo === "cerebro") {
    const otro = cerebros.find((c) => c.id === destino.id);
    return otro ? otro.name : `Cerebro no encontrado (${destino.id.slice(0, 8)})`;
  }
  if (destino.tipo === "cuenta") return `Cuenta externa «${destino.id}»`;
  const entidad = entidades.find((e) => e.id === destino.id && e.tipo === destino.tipo);
  const etiqueta = destino.tipo === "grupo" ? "Grupo" : destino.tipo === "comunidad" ? "Comunidad" : "Página";
  return entidad ? `${etiqueta} «${entidad.nombre}»` : `${etiqueta} no encontrado (${destino.id.slice(0, 8)})`;
}

export function alcanceResumido(alcance: VinculoTelepatico["alcance"]): string {
  if (alcance.completo) return "Cerebro completo";
  const partes: string[] = [];
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  if (alcance.memorias && alcance.memorias.length) partes.push(plural(alcance.memorias.length, "memoria", "memorias"));
  if (alcance.archivos && alcance.archivos.length) partes.push(plural(alcance.archivos.length, "archivo", "archivos"));
  if (alcance.carpetas && alcance.carpetas.length) partes.push(plural(alcance.carpetas.length, "carpeta", "carpetas"));
  if (alcance.configuraciones && alcance.configuraciones.length) partes.push(plural(alcance.configuraciones.length, "configuración", "configuraciones"));
  return partes.length ? partes.join(", ") : "Nada seleccionado";
}

export const ETIQUETAS_CONFIGURACION: Record<(typeof CONFIGURACIONES_TELEPATIA)[number], string> = {
  servers: "Servidores",
  runtimes: "Entornos de ejecución",
  skills: "Habilidades",
  storage: "Almacenamiento",
  apps: "Aplicaciones",
  moa: "Mezcla de modelos",
  channels: "Canales",
  conectores: "Conectores",
  "includes.personalities": "Personalidades incluidas",
};

export function etiquetaConfiguracion(clave: string): string {
  return ETIQUETAS_CONFIGURACION[clave as keyof typeof ETIQUETAS_CONFIGURACION] ?? clave;
}

export const CONFIGURACIONES_DEL_CEREBRO = ["includes.personalities"] as const;

export function esConfiguracionDelCerebro(clave: string): boolean {
  return (CONFIGURACIONES_DEL_CEREBRO as readonly string[]).includes(clave);
}

export function clavesDeAlcance(v: VinculoTelepatico): string[] {
  return v.alcance.completo ? [...CONFIGURACIONES_TELEPATIA] : [...(v.alcance.configuraciones || [])];
}

export interface AmbitoVinculo {
  ambitoTipo: "cerebro" | "memoria" | "carpeta";
  ambitoId: string;
}

export function ambitoExterno(
  v: VinculoTelepatico,
  cerebroId: string,
): AmbitoVinculo {
  const alcanceParcial = v.alcance.completo ? undefined : v.alcance;
  const memorias: readonly string[] = alcanceParcial?.memorias || [];
  const archivos: readonly string[] = alcanceParcial?.archivos || [];
  const carpetas: readonly string[] = alcanceParcial?.carpetas || [];
  if (!v.alcance.completo && memorias.length === 1 && !archivos.length && !carpetas.length) {
    return { ambitoTipo: "memoria", ambitoId: memorias[0] as string };
  }
  if (!v.alcance.completo && archivos.length === 1 && !memorias.length && !carpetas.length) {
    return { ambitoTipo: "memoria", ambitoId: archivos[0] as string };
  }
  if (!v.alcance.completo && carpetas.length === 1 && !memorias.length && !archivos.length) {
    return { ambitoTipo: "carpeta", ambitoId: carpetas[0] as string };
  }
  return { ambitoTipo: "cerebro", ambitoId: cerebroId };
}

export interface EstadoVinculo {
  estado: "activo" | "pausado" | "pendiente" | "caducado";
  motivo: string;
}

export function estadoConMotivo(v: VinculoTelepatico, ahora: number = Date.now()): EstadoVinculo {
  if (v.estado === "pausado") return { estado: "pausado", motivo: "Pausado a mano; no se sincroniza." };
  if (v.estado === "pendiente") return { estado: "pendiente", motivo: "Esperando que el otro lado lo acepte." };
  const expiraEn = v.expiraEn && v.expiraEn !== null ? v.expiraEn : v.fechaCaducidad;
  if (expiraEn && estaCaducado({ ...v, fechaCaducidad: expiraEn }, ahora)) {
    return { estado: "caducado", motivo: `Caducó el ${fechaCorta(expiraEn)}.` };
  }
  if (!v.ultimaSync) return { estado: "activo", motivo: "Activo; todavía no se ha sincronizado." };
  return { estado: "activo", motivo: `Activo; última sincronización ${fechaCorta(v.ultimaSync)}.` };
}

export function direccionEnPalabras(direccion?: "enviar" | "recibir" | "ambas"): string {
  if (!direccion) return "Sin dirección";
  if (direccion === "enviar") return "Enviar desde este cerebro";
  if (direccion === "recibir") return "Recibir en este cerebro";
  return "En ambas direcciones";
}

export function accesoEnPalabras(acceso?: "leer" | "escribir"): string {
  if (!acceso) return "Sin acceso definido";
  return acceso === "escribir" ? "Lectura y escritura" : "Solo lectura";
}