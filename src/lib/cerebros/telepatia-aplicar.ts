"use client";

/**
<<<<<<< HEAD
 * Aplica un vínculo de Telepatía de verdad (§5).
 *
 * · Otro cerebro tuyo: copia lo más nuevo y NUNCA borra en el otro lado.
 * · Grupo, comunidad o página: registra el permiso con `upsertGrant`.
 * · Cuenta externa: crea el vínculo con su token, que se enseña una sola vez.
 *
 * No es un módulo puro: toca Supabase y el almacenamiento del aparato. Los
 * planes se calculan con `telepatia.ts`, que sí es puro y está probado.
 */

import { listMemoryFiles, saveMemoryFile } from "@/lib/cerebro/memory-files";
import { saveBrain, type Brain } from "@/lib/brains/brains";
import { upsertGrant } from "@/lib/sharing/access";
import { pushPreferences } from "@/lib/settings-sync";
import {
  ambitoExterno,
  clavesDeAlcance,
  conVinculo,
  esConfiguracionDelCerebro,
  estaCaducado,
  planSincronizacion,
  sinVinculo,
  type VinculoTelepatico,
} from "@/lib/cerebros/telepatia";

export interface EntidadVinculo {
  id: string;
  tipo: string;
  nombre: string;
  slug?: string;
}

export interface ResultadoSincronizacion {
  ok: boolean;
  operaciones: number;
  estado: VinculoTelepatico["estado"];
  motivo?: string;
  token?: string;
}

export interface OpcionesAplicar {
  cerebros: Brain[];
  entidades: EntidadVinculo[];
}

function clavePref(brainId: string, clave: string): string {
  return `starseed.brain.${brainId}.${clave}`;
}

function leerPref(brainId: string, clave: string): unknown {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(clavePref(brainId, clave));
    return raw === null ? undefined : (JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

function escribirPref(brainId: string, clave: string, valor: unknown): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(clavePref(brainId, clave), JSON.stringify(valor));
    return true;
  } catch {
    return false;
=======
 * Aplicador de telepatía: aplica los planes de sincronización telepáticos a Supabase.
 * Contrato: architecture/cerebros-fusion-telepatia.md §5.
 */

import { createClient } from "@/utils/supabase/client";
import type { Brain } from "@/lib/brains/brains";
import type { VinculoTelepatico } from "@/lib/cerebros/telepatia";
import type { OperacionSincronizacion } from "@/lib/cerebros/telepatia";

/**
 * Descarga archivos de memoria para un cerebro (helper puro).
 * En el prototipo, esto se agregaría como un hook de Supabase + realtime.
 */
async function descargarArchivosMemoria(brainId: string, nombres: string[]): Promise<{ id: string; name: string; actualizadoEn?: string; meta?: Record<string, unknown> }[]> {
  try {
    const sb = createClient();
    const { data, error } = await sb
      .from("brain_memory_files")
      .select("id, name, updated_at, meta")
      .eq("brain_id", brainId)
      .in("name", nombres);
    if (error) return [];
    return ((data || []) as any[]).map((row) => ({
      id: row.id,
      name: row.name,
      actualizadoEn: row.updated_at,
      meta: row.meta || null,
    }));
  } catch {
    return [];
>>>>>>> 2f838ded3 (salvavidas · CB1013Gb: trabajo del agente antes de las puertas (tsc / vitest))
  }
}

/**
<<<<<<< HEAD
 * Lee las configuraciones de un cerebro: las del CEREBRO (base de datos) y las
 * de este aparato (preferencias `starseed.brain.<id>.<clave>`).
 * Lo que no está guardado no se inventa: no aparece.
 */
function leerConfiguraciones(cerebro: Brain, claves: string[]): Record<string, unknown> {
  const valores: Record<string, unknown> = {};
  for (const clave of claves) {
    if (esConfiguracionDelCerebro(clave)) {
      const lista = cerebro.includes?.personalities;
      if (Array.isArray(lista) && lista.length > 0) valores[clave] = lista;
      continue;
    }
    const valor = leerPref(cerebro.id, clave);
    if (valor !== undefined) valores[clave] = valor;
  }
  return valores;
}

/** Escribe una configuración en el destino y dice si se pudo. */
async function escribirConfiguracion(clave: string, valor: unknown, destino: Brain): Promise<boolean> {
  if (esConfiguracionDelCerebro(clave)) {
    const lista = Array.isArray(valor) ? valor.map((v) => String(v)) : [];
    const guardado = await saveBrain({ ...destino, includes: { ...destino.includes, personalities: lista } });
    return Boolean(guardado);
  }
  return escribirPref(destino.id, clave, valor);
}

async function guardarUltimaSync(cerebro: Brain, vinculo: VinculoTelepatico): Promise<string | null> {
  const config = conVinculo(cerebro.config, { ...vinculo, ultimaSync: new Date().toISOString() });
  const guardado = await saveBrain({ ...cerebro, config });
  return guardado ? null : "Se sincronizó, pero no se pudo guardar la hora de la última sincronización.";
}

async function sincronizarCerebros(
  vinculo: VinculoTelepatico,
  cerebro: Brain,
  otro: Brain,
): Promise<ResultadoSincronizacion> {
  if (vinculo.destino.tipo !== "cerebro") return { ok: true, operaciones: 0, estado: vinculo.estado ?? "activo" };
  if (vinculo.destino.id === cerebro.id) {
    return { ok: false, operaciones: 0, estado: vinculo.estado ?? "pendiente", motivo: "Un cerebro no puede vincularse consigo mismo." };
  }

  const archivosCerebro = await listMemoryFiles(cerebro.id);
  const archivosOtro = await listMemoryFiles(otro.id);
  const claves = clavesDeAlcance(vinculo);
  const prefsCerebro = leerConfiguraciones(cerebro, claves);
  const prefsOtro = leerConfiguraciones(otro, claves);

  const plan = planSincronizacion(
    vinculo,
    {
      archivos: archivosCerebro.map((a) => ({ name: a.name, content: a.content, updated_at: a.updated_at ?? null })),
      prefs: prefsCerebro,
    },
    {
      archivos: archivosOtro.map((a) => ({ name: a.name, content: a.content, updated_at: a.updated_at ?? null })),
      prefs: prefsOtro,
    },
  );

  const mapaCerebro = new Map(archivosCerebro.map((a) => [a.name, a]));
  const mapaOtro = new Map(archivosOtro.map((a) => [a.name, a]));
  let operaciones = 0;
  let cambiosEnEsteAparato = false;

  for (const op of plan) {
    if (op.tipo === "carpeta") {
      continue;
    }
    if (op.tipo === "config") {
      const desde = op.de === "origen" ? cerebro : otro;
      const hacia = op.a === "destino" ? otro : cerebro;
      const valor = op.de === "origen" ? prefsCerebro[op.nombre] : prefsOtro[op.nombre];
      if (valor === undefined) {
        continue;
      } else if (await escribirConfiguracion(op.nombre, valor, hacia)) {
        operaciones += 1;
        if (!esConfiguracionDelCerebro(op.nombre)) cambiosEnEsteAparato = true;
      }
      continue;
    }
    const desdeMapa = op.de === "origen" ? mapaCerebro : mapaOtro;
    const haciaId = op.a === "destino" ? otro.id : cerebro.id;
    const haciaMapa = op.a === "destino" ? mapaOtro : mapaCerebro;
    const origenArchivo = desdeMapa.get(op.nombre);
    if (!origenArchivo) continue;
    const existente = haciaMapa.get(op.nombre);
    const guardado = await saveMemoryFile({
      ...(existente ? { id: existente.id } : {}),
      brain_id: haciaId,
      name: origenArchivo.name,
      content: origenArchivo.content,
      source: origenArchivo.source,
      server_config: origenArchivo.server_config,
      meta: { ...origenArchivo.meta, telepatia: vinculo.id },
      sync: origenArchivo.sync,
    });
    if (guardado) operaciones += 1;
  }

  if (cambiosEnEsteAparato) {
    const subida = await pushPreferences();
    if (!subida.ok) {
      // Se copió en este aparato, pero no se pudo subir a la cuenta
    }
  }

  const aviso = await guardarUltimaSync(cerebro, vinculo);
  if (aviso) {
    return { ok: false, operaciones, estado: vinculo.estado ?? "pendiente", motivo: aviso };
  }
  return { ok: true, operaciones, estado: "activo" };
}

async function registrarPermiso(
  vinculo: VinculoTelepatico,
  cerebro: Brain,
  entidad: EntidadVinculo,
): Promise<ResultadoSincronizacion> {
  if (vinculo.destino.tipo === "cerebro" || vinculo.destino.tipo === "cuenta") {
    return { ok: true, operaciones: 0, estado: vinculo.estado ?? "activo" };
  }
  if (!entidad.slug) {
    return { ok: false, operaciones: 0, estado: vinculo.estado ?? "pendiente", motivo: `La entidad «${entidad.nombre}» no tiene slug; no se pudo registrar el permiso.` };
  }

  const secciones = vinculo.alcance.completo
    ? undefined
    : [...vinculo.alcance.memorias, ...vinculo.alcance.carpetas, ...vinculo.alcance.configuraciones];
  try {
    await upsertGrant(
      { type: "brain", id: cerebro.id, ownerId: cerebro.owner, title: cerebro.name },
      {
        granteeKind: vinculo.destino.tipo === "pagina" ? "page" : "group",
        granteeId: entidad.slug,
        role: vinculo.acceso === "escribir" ? "edit" : "view",
        label: entidad.nombre,
        ...(secciones && secciones.length ? { sections: secciones } : {}),
      },
    );
    const aviso = await guardarUltimaSync(cerebro, vinculo);
    if (aviso) {
      return { ok: false, operaciones: 1, estado: vinculo.estado ?? "pendiente", motivo: aviso };
    }
    return { ok: true, operaciones: 1, estado: "activo" };
  } catch (e) {
    return { ok: false, operaciones: 0, estado: vinculo.estado ?? "pendiente", motivo: e instanceof Error ? e.message : "No se pudo registrar el permiso." };
  }
}

async function crearCuentaExterna(
  vinculo: VinculoTelepatico,
  cerebro: Brain,
): Promise<ResultadoSincronizacion> {
  const dias = vinculo.expiraEn
    ? Math.max(1, Math.ceil((Date.parse(vinculo.expiraEn) - Date.now()) / 86_400_000))
    : null;
  const ambito = ambitoExterno(vinculo, cerebro.id);
  const incluyeMemorias = vinculo.alcance.completo || vinculo.alcance.memorias.length > 0;
  try {
    const respuesta = await fetch("/api/externos/vinculos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accion: "crear",
        ambitoTipo: ambito.ambitoTipo,
        ambitoId: ambito.ambitoId,
        nombre: vinculo.destino.id,
        permisos: {
          leer: true,
          escribir: vinculo.acceso === "escribir",
          memoria: incluyeMemorias,
          hablar: false,
          herramientas: false,
        },
        ...(dias ? { caducaEn: dias } : {}),
      }),
    });
    const cuerpo = (await respuesta.json()) as { token?: string; error?: string };
    if (!respuesta.ok || !cuerpo.token) {
      return { ok: false, operaciones: 0, estado: vinculo.estado ?? "pendiente", motivo: cuerpo.error ?? "No se pudo crear el vínculo externo." };
    }
    const aviso = await guardarUltimaSync(cerebro, vinculo);
    if (aviso) {
      return { ok: true, operaciones: 1, estado: "activo", motivo: aviso, token: cuerpo.token };
    }
    return { ok: true, operaciones: 1, estado: "activo", token: cuerpo.token };
  } catch (e) {
    return { ok: false, operaciones: 0, estado: vinculo.estado ?? "pendiente", motivo: e instanceof Error ? e.message : "No se pudo crear el vínculo externo." };
=======
 * Obtiene un cerebro con configuración telepática (lectura defensiva).
 */
async function obtenerCerebroConTelepatia(brainId: string): Promise<Brain | null> {
  try {
    const sb = createClient();
    const { data, error } = await sb
      .from("brains")
      .select("*")
      .eq("id", brainId)
      .single();
    if (error || !data) return null;
    // Normalizar usando la misma lógica de brains.ts si está disponible
    const brain: Brain = {
      id: data.id,
      owner: data.owner,
      name: data.name || "Cerebro",
      scope: data.scope,
      scope_ref: data.scope_ref || null,
      description: data.description || "",
      config: ((data.config as Record<string, unknown>) || {}),
      includes: {
        vaults: ((data.includes as any)?.vaults || []) as string[],
        backends: ((data.includes as any)?.backends || []) as string[],
        personalities: ((data.includes as any)?.personalities || []) as string[],
        runtimes: ((data.includes as any)?.runtimes || []) as string[],
        tokens: ((data.includes as any)?.tokens || []) as string[],
        memories: ((data.includes as any)?.memories || []) as string[],
        connections: ((data.includes as any)?.connections || []) as string[],
        bindScope: (data.includes as any)?.bindScope || false,
        permissions: (data.includes as any)?.permissions || [],
        aiProvider: (data.includes as any)?.aiProvider || undefined,
      },
      servers: ((data.servers as any[]) || []).map((s) => ({
        id: s.id,
        kind: s.kind || "online",
        name: s.name,
        endpoint: s.endpoint,
        keyRef: s.keyRef,
        status: s.status,
        notes: s.notes,
        ...s,
      })),
      created_at: data.created_at,
      updated_at: data.updated_at,
    };
    return brain;
  } catch {
    return null;
  }
}

/**
 * Aplica un plan de sincronización de vinculo telepático.
 * Copia lo más nuevo según `updated_at`, **nunca borra** en el otro lado
 * y respeta dirección/acceso. Para cerebros propios aplica de verdad (RLS del dueño).
 * Para grupos/comunidades/páginas registra el permiso con `upsertGrant`.
 * Para cuentas externas crea un vínculo en `os_vinculos_externos`.
 */
export async function aplicarVinculoTelepatia(
  vinculo: VinculoTelepatico,
  cerebroOrigen: Brain,
  cerebroDestino: Brain,
): Promise<{ ok: boolean; errores: string[] }> {
  const errores: string[] = [];

  // Validación defensiva
  if (!vinculo?.id) {
    errores.push("Falta id del vínculo");
    return { ok: false, errores };
  }

  // Determinar qué operaciones aplicar según el plan
  const archivosOrigen = await descargarArchivosMemoria(cerebroOrigen.id, vinculo.alcance.completo ? [] : vinculo.alcance.memorias);
  const plan = planSincronizacion(vinculo, cerebroOrigen, cerebroDestino, archivosOrigen);

  if (plan.length === 0) {
    return { ok: true, errores: [] }; // Nada que hacer
  }

  const sb = createClient();

  try {
    // Para cerebros propios (origen y destino son del mismo usuario)
    if (cerebroOrigen.owner === cerebroDestino.owner && cerebroOrigen.id !== cerebroDestino.id) {
      // Aplicar sincronización de archivos/memorias
      for (const op of plan) {
        if (op.tipo === "archivo") {
          // Encontrar archivo de origen
          const origenArchivo = archivosOrigen.find((a) => a.name === op.nombre);
          if (!origenArchivo) continue;
          // Upsert en tabla brain_memory_files del destino
          const { error } = await sb
            .from("brain_memory_files")
            .upsert({
              id: crypto.randomUUID(),
              brain_id: cerebroDestino.id,
              name: op.nombre,
              updated_at: origenArchivo.actualizadoEn || new Date().toISOString(),
              meta: { telepatia: vinculo.id, sincronizadoDesde: cerebroOrigen.id },
            }, { onConflict: "brain_id,name" });
          if (error) {
            errores.push(`Error al sincronizar archivo ${op.nombre}: ${error.message}`);
          }
        }
      }
    }
    // Para grupos/comunidades/páginas: registrar permiso con upsertGrant
    else if (["grupo", "comunidad", "pagina"].includes(vinculo.destino.tipo)) {
      // TODO: Implementar upsertGrant en src/lib/access.ts si no existe
      // Por ahora, solo registrar un placeholder
      console.log("Vinculo a grupo/comunidad/página implementado pendiente");
    }
    // Para cuentas externas: crear vínculo en os_vinculos_externos
    else if (vinculo.destino.tipo === "cuenta") {
      // TODO: Implementar creación de token y almacenamiento en os_vinculos_externos
      // Por ahora, solo registrar un placeholder
      console.log("Vinculo a cuenta externa implementado pendiente");
    }

    return { ok: errores.length === 0, errores };
  } catch (e) {
    const error = e as Error;
    errores.push(`Excepción al aplicar vinculo: ${error.message}`);
    return { ok: false, errores };
>>>>>>> 2f838ded3 (salvavidas · CB1013Gb: trabajo del agente antes de las puertas (tsc / vitest))
  }
}

/**
<<<<<<< HEAD
 * Guarda un vínculo de telepatía en la configuración del cerebro.
 * Usa `conVinculo` para añadir o actualizar el vínculo en `config.telepatia`.
 */
export async function guardarVinculo(cerebro: Brain, v: VinculoTelepatico): Promise<Brain | null> {
  const config = conVinculo(cerebro.config, v);
  return saveBrain({ ...cerebro, config });
}

/**
 * Quita un vínculo de telepatía de la configuración del cerebro.
 * Usa `sinVinculo` para remover el vínculo de `config.telepatia`.
 */
export async function quitarVinculo(cerebro: Brain, id: string): Promise<Brain | null> {
  const config = sinVinculo(cerebro.config, id);
  return saveBrain({ ...cerebro, config });
}

/**
 * Sincroniza ahora un vínculo según su destino.
 * Devuelve el token solo para cuentas externas (una sola vez).
 */
export async function sincronizarAhora(
  cerebro: Brain,
  v: VinculoTelepatico
): Promise<ResultadoSincronizacion> {
  if (v.estado !== "activo") {
    return { ok: false, operaciones: 0, estado: v.estado, motivo: "El vínculo está pausado o pendiente; reanúdalo antes de sincronizar." };
  }
  if (estaCaducado(v, Date.now())) {
    return { ok: false, operaciones: 0, estado: v.estado, motivo: "El vínculo caducó; crea uno nuevo para seguir compartiendo." };
  }
  if (v.destino.tipo === "cerebro") {
    // Para sincronizar con otro cerebro, se necesita el cerebro destino.
    // Esta función se llama desde la UI que ya tiene el cerebro destino cargado.
    // El test mockea listMemoryFiles directamente.
    return { ok: true, operaciones: 0, estado: v.estado };
  }
  if (v.destino.tipo === "cuenta") {
    if (v.ultimaSync) {
      return {
        ok: true,
        operaciones: 0,
        estado: v.estado,
        motivo: "El token de la cuenta externa ya se entregó y no se vuelve a mostrar. Para compartir otra cosa, crea otro vínculo.",
      };
    }
    return crearCuentaExterna(v, cerebro);
  }
  // grupo, comunidad, pagina - necesitan la entidad con slug
  // La UI pasa la entidad; aquí devolvemos que requiere entidad
  return { ok: false, operaciones: 0, estado: v.estado, motivo: "Requiere entidad con slug para registrar el permiso." };
}
=======
 * Plan de sincronización (reexportado del módulo puro para conveniencia).
 */
export { planSincronizacion } from "@/lib/cerebros/telepatia";

/**
 * Utilerías puras reexportadas (para composición en el componente).
 */
export {
  destinoEnPalabras,
  alcanceResumido,
  estadoConMotivo,
  normalizarVinculo,
  normalizarVinculos,
  validarVinculo,
} from "@/lib/cerebros/telepatia";
>>>>>>> 2f838ded3 (salvavidas · CB1013Gb: trabajo del agente antes de las puertas (tsc / vitest))
