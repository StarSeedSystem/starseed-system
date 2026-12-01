// ══════════════════════════════════════════════════════════════════════
// Agent-Reach — Utilidades para integración en el enjambre
// ══════════════════════════════════════════════════════════════════════

import type { IntegrationConfig, IntegrationResult } from "../types";
import {
  web_search,
  read_web,
  read_youtube,
  read_github,
  health,
} from "./agent-reach";

/**
 * Códigos de error del CLI Agent-Reach v1.6 y acción recomendada.
 */
export const ERRORES_CLI: Record<string, { accion: string; reintentar: boolean; esperaMs?: number }> = {
  NEED_SETUP: { accion: "Ejecutar `agent-reach add <canal>` o `configure <clave>`", reintentar: true },
  NEED_LOGIN: { accion: "Usuario ejecuta `agent-reach login <canal>`; no loguear por él", reintentar: false },
  UPSTREAM_BROKEN: { accion: "Registrar error; `agent-reach update` una vez tras acuerdo", reintentar: false },
  TIMEOUT: { accion: "Verificar etapa y `agent-reach doctor --text`; no reintentar en bucle", reintentar: false },
  RATE_LIMITED: { accion: "Esperar `retry_after_seconds`; no cambiar backend", reintentar: true, esperaMs: 60_000 },
  PLATFORM_BLOCKED: { accion: "Parar; usuario resuelve en página oficial; no cambiar cuenta/backend", reintentar: false },
  BUSY: { accion: "Reintentar luego o tras login; no cerrar ventana", reintentar: true, esperaMs: 120_000 },
  NOT_FOUND: { accion: "Verificar enlace/ID", reintentar: false },
  BAD_INPUT: { accion: "Corregir argumentos; `agent-reach channels`", reintentar: false },
  BAD_OUTPUT: { accion: "Versión <1.6; `agent-reach update`", reintentar: true },
};

/**
 * Ramifica según código de error del CLI.
 * Devuelve { continuar, mensaje, esperaMs }.
 */
export function manejarErrorReach(resultado: IntegrationResult): { continuar: boolean; mensaje: string; esperaMs?: number } {
  if (resultado.ok) return { continuar: true, mensaje: "Éxito" };

  const code = (resultado.data as any)?.code as string | undefined;
  const hint = (resultado.data as any)?.hint as string | undefined;
  const motivo = (resultado.data as any)?.motivo as string | undefined;

  if (motivo === "NEED_LOGIN_BLOQUEADO") {
    return {
      continuar: false,
      mensaje: `Canal con sesión requerido pero apagado (R1). ${resultado.error}. Activar STARSEED_AGENT_REACH_LOGIN=1 o usar canal público.`,
    };
  }

  if (!code) {
    return { continuar: false, mensaje: `Error sin código: ${resultado.error}` };
  }

  const info = ERRORES_CLI[code];
  if (!info) {
    return { continuar: false, mensaje: `Código desconocido ${code}: ${resultado.error}. Hint: ${hint || "ninguna"}` };
  }

  return { continuar: info.reintentar, mensaje: `${code}: ${info.accion}. ${hint ? `Origen: ${hint}` : ""}`, esperaMs: info.esperaMs };
}

/**
 * Ejecuta con reintentos controlados según código de error.
 */
export async function ejecutarConReintentos(
  fn: () => Promise<IntegrationResult>,
  maxIntentos = 3,
  onProgreso?: (intento: number, msg: string) => void
): Promise<IntegrationResult> {
  let ultimo: IntegrationResult;

  for (let intento = 1; intento <= maxIntentos; intento++) {
    const resultado = await fn();
    ultimo = resultado;

    if (resultado.ok) return resultado;

    const { continuar, mensaje, esperaMs } = manejarErrorReach(resultado);
    onProgreso?.(intento, mensaje);

    if (!continuar) break;

    if (esperaMs && esperaMs > 0) {
      onProgreso?.(intento, `Esperando ${esperaMs}ms...`);
      await new Promise((r) => setTimeout(r, esperaMs));
    }
  }

  return ultimo!;
}

/**
 * Tipos de tarea del enjambre.
 */
export interface TareaBusqueda {
  tipo: "busqueda";
  consulta: string;
  limite?: number;
  fuentes?: ("web" | "github" | "bilibili" | "youtube" | "v2ex" | "xueqiu")[];
}

export interface TareaLectura {
  tipo: "lectura";
  url: string;
}

export interface TareaYouTube {
  tipo: "youtube";
  url: string;
  accion: "subtitle" | "transcribe";
}

export type TareaReach = TareaBusqueda | TareaLectura | TareaYouTube;

export interface ResultadoTarea {
  ok: boolean;
  tarea: TareaReach;
  contenido?: string;
  items?: Array<{ title: string; url: string; author?: string; published_at?: string; text: string }>;
  error?: string;
  code?: string;
  hint?: string;
}

/**
 * Ejecuta una tarea del enjambre usando Agent Reach.
 */
export async function ejecutarTareaReach(cfg: IntegrationConfig, tarea: TareaReach): Promise<ResultadoTarea> {
  switch (tarea.tipo) {
    case "busqueda": {
      const fuentes = tarea.fuentes ?? ["web"];
      const resultados: ResultadoTarea[] = [];

      for (const fuente of fuentes) {
        let res: IntegrationResult;
        switch (fuente) {
          case "web":
            res = await web_search(cfg, { q: tarea.consulta, limit: tarea.limite ?? 5 });
            break;
          case "github":
            res = await read_github(cfg, { url: `https://github.com/search?q=${encodeURIComponent(tarea.consulta)}` });
            break;
          case "bilibili":
            res = await web_search(cfg, { q: `site:bilibili.com ${tarea.consulta}`, limit: tarea.limite ?? 5 });
            break;
          case "youtube":
            res = await web_search(cfg, { q: `site:youtube.com ${tarea.consulta}`, limit: tarea.limite ?? 5 });
            break;
          case "v2ex":
            res = await web_search(cfg, { q: `site:v2ex.com ${tarea.consulta}`, limit: tarea.limite ?? 5 });
            break;
          case "xueqiu":
            res = await web_search(cfg, { q: `site:xueqiu.com ${tarea.consulta}`, limit: tarea.limite ?? 5 });
            break;
          default:
            res = { ok: false, error: `Fuente no soportada: ${fuente}` };
        }

        resultados.push({
          ok: res.ok,
          tarea,
          contenido: res.ok ? (res.data as any)?.content : undefined,
          items: res.ok ? (res.data as any)?.items : undefined,
          error: res.ok ? undefined : res.error,
          code: res.ok ? undefined : (res.data as any)?.code,
          hint: res.ok ? undefined : (res.data as any)?.hint,
        });
      }

      const exito = resultados.find((r) => r.ok);
      return exito ?? resultados[resultados.length - 1];
    }

    case "lectura": {
      const res = await read_web(cfg, { url: tarea.url });
      return {
        ok: res.ok,
        tarea,
        contenido: res.ok ? (res.data as any)?.content : undefined,
        items: res.ok ? (res.data as any)?.items : undefined,
        error: res.ok ? undefined : res.error,
        code: res.ok ? undefined : (res.data as any)?.code,
        hint: res.ok ? undefined : (res.data as any)?.hint,
      };
    }

    case "youtube": {
      const res = await read_youtube(cfg, { url: tarea.url });
      return {
        ok: res.ok,
        tarea,
        contenido: res.ok ? (res.data as any)?.content : undefined,
        items: res.ok ? (res.data as any)?.items : undefined,
        error: res.ok ? undefined : res.error,
        code: res.ok ? undefined : (res.data as any)?.code,
        hint: res.ok ? undefined : (res.data as any)?.hint,
      };
    }
  }
}

/**
 * Verifica disponibilidad de Agent Reach en la neurona.
 */
export async function verificarDisponibilidad(cfg: IntegrationConfig): Promise<{ disponible: boolean; version?: string; error?: string }> {
  const res = await health(cfg);
  if (res.ok) return { disponible: true, version: (res.data as any)?.version as string | undefined };
  return { disponible: false, error: res.error };
}

/**
 * Worker que procesa cola de tareas Reach.
 */
export async function workerReach(
  cfg: IntegrationConfig,
  cola: TareaReach[],
  onProgreso?: (completadas: number, total: number, actual: TareaReach) => void
): Promise<ResultadoTarea[]> {
  const resultados: ResultadoTarea[] = [];

  const { disponible, version, error } = await verificarDisponibilidad(cfg);
  if (!disponible) {
    return cola.map((t) => ({ ok: false, tarea: t, error: `Agent Reach no disponible: ${error}` }));
  }

  for (let i = 0; i < cola.length; i++) {
    const tarea = cola[i];
    onProgreso?.(i, cola.length, tarea);

    const resultado = await ejecutarTareaReach(cfg, tarea);
    resultados.push(resultado);

    if (i < cola.length - 1) await new Promise((r) => setTimeout(r, 500));
  }

  return resultados;
}

/**
 * Formatea resultados para integración en commit/PR.
 */
export function formatearParaIntegracion(resultados: ResultadoTarea[]): string {
  const exitosos = resultados.filter((r) => r.ok);
  const fallidos = resultados.filter((r) => !r.ok);

  let md = `# Resultado Agent Reach\n\n`;
  md += `**Ejecutado:** ${new Date().toISOString()}\n`;
  md += `**Tareas:** ${resultados.length} (${exitosos.length} ok, ${fallidos.length} fallidas)\n\n`;

  if (exitosos.length > 0) {
    md += `## ✅ Exitosas\n\n`;
    exitosos.forEach((r) => {
      const q = r.tarea.tipo === "busqueda" ? (r.tarea as any).consulta : (r.tarea as any).url;
      md += `- **${r.tarea.tipo}**: \`${q}\` — ${r.items?.length || 0} items\n`;
      if (r.contenido) md += `  \n${r.contenido.slice(0, 500)}...\n\n`;
    });
  }

  if (fallidos.length > 0) {
    md += `## ❌ Fallidas\n\n`;
    fallidos.forEach((r) => {
      const q = r.tarea.tipo === "busqueda" ? (r.tarea as any).consulta : (r.tarea as any).url;
      md += `- **${r.tarea.tipo}**: \`${q}\`\n`;
      md += `  - Error: ${r.error}\n`;
      if (r.code) md += `  - Código: ${r.code}\n`;
      if (r.hint) md += `  - Pista: ${r.hint}\n`;
      md += `\n`;
    });
  }

  return md;
}