// ══════════════════════════════════════════════════════════════════════
// Ejemplo completo de uso de Agent-Reach en un agente del enjambre
// ══════════════════════════════════════════════════════════════════════

import type { IntegrationConfig, IntegrationResult } from "@/lib/integrations/types";
import {
  web_search,
  read_web,
  read_youtube,
  read_github,
  health,
  interpretarRespuestaProxy,
  interpretarSalud,
} from "@/lib/integrations/clients/agent-reach";
import { HINT_INSTALACION } from "@/lib/integrations/agent-reach-comandos";

// Configuración mínima del agente (en la práctica viene del contexto de Aurora)
const cfg: IntegrationConfig = {
  apiKey: "", // No se usa; el proxy usa sesión Supabase o STARSEED_LOCAL=1
  baseUrl: "",
  model: "agent-reach",
  temperature: 0,
  maxTokens: 4000,
};

// ══════════════════════════════════════════════════════════════════════
// 1. VERIFICAR SALUD AL INICIO
// ══════════════════════════════════════════════════════════════════════

async function verificarSalud(): Promise<{ ok: boolean; version?: string; error?: string }> {
  const r = await health(cfg);
  if (!r.ok) {
    return { ok: false, error: `${r.error}\n\n${HINT_INSTALACION}` };
  }
  const version = (r.data as { version?: string })?.version ?? "desconocida";
  return { ok: true, version };
}

// ══════════════════════════════════════════════════════════════════════
// 2. BÚSQUEDA WEB GENERAL (multi-backend gratis)
// ══════════════════════════════════════════════════════════════════════

async function buscarEnWeb(termino: string, limite = 5): Promise<IntegrationResult> {
  console.log(`[agent-reach] Buscando: "${termino}" (límite ${limite})`);
  return web_search(cfg, { q: termino, limit: limite });
}

// ══════════════════════════════════════════════════════════════════════
// 3. LECTURA DE PÁGINA WEB / X / REDDIT / GITHUB / GENÉRICO
// ══════════════════════════════════════════════════════════════════════

async function leerPagina(url: string): Promise<IntegrationResult> {
  console.log(`[agent-reach] Leyendo: ${url}`);
  return read_web(cfg, { url });
}

// ══════════════════════════════════════════════════════════════════════
// 4. TRANSCRIPCIÓN DE YOUTUBE
// ══════════════════════════════════════════════════════════════════════

async function transcribirYouTube(url: string): Promise<IntegrationResult> {
  console.log(`[agent-reach] Transcribiendo YouTube: ${url}`);
  return read_youtube(cfg, { url });
}

// ══════════════════════════════════════════════════════════════════════
// 5. LECTURA DE GITHUB (archivo, repo, issue, PR)
// ══════════════════════════════════════════════════════════════════════

async function leerGitHub(ref: string): Promise<IntegrationResult> {
  console.log(`[agent-reach] Leyendo GitHub: ${ref}`);
  return read_github(cfg, { url: ref });
}

// ══════════════════════════════════════════════════════════════════════
// 6. MANEJO UNIFICADO DE ERRORES SEGÚN CÓDIGO
// ══════════════════════════════════════════════════════════════════════

type ErrorCode =
  | "NEED_SETUP"
  | "NEED_LOGIN"
  | "UPSTREAM_BROKEN"
  | "TIMEOUT"
  | "RATE_LIMITED"
  | "PLATFORM_BLOCKED"
  | "BUSY"
  | "NOT_FOUND"
  | "BAD_INPUT"
  | "NEED_LOGIN_BLOQUEADO"
  | "DESCONOCIDA"
  | "BAD_OUTPUT"
  | "UNKNOWN";

function manejarError(r: IntegrationResult, contexto: string): string {
  if (r.ok) return ""; // No hay error

  const code = (r.data as { code?: string })?.code as ErrorCode | undefined;
  const hint = (r.data as { hint?: string })?.hint;
  const motivo = (r.data as { motivo?: string })?.motivo;

  switch (code) {
    case "NEED_SETUP":
      return `⚠️ [${contexto}] Agent-Reach necesita configuración: ${r.error}${hint ? `\n💡 ${hint}` : ""}`;
    case "NEED_LOGIN":
      return `🔒 [${contexto}] El canal requiere login (R1 lo bloquea): ${r.error}. Entregando resultados públicos disponibles.`;
    case "NEED_LOGIN_BLOQUEADO":
      return `🔒 [${contexto}] Canal con sesión apagado (R1): ${r.error}. Usa capacidades públicas (web-search, read-web, youtube-transcript, github-read, bilibili).`;
    case "UPSTREAM_BROKEN":
      return `🔧 [${contexto}] Servicio de origen roto: ${r.error}${hint ? `\n💡 ${hint}` : ""}. El usuario puede aceptar "agent-reach update" una vez.`;
    case "TIMEOUT":
      return `⏱️ [${contexto}] Tiempo agotado: ${r.error}. No reintentes en bucle; prueba más tarde.`;
    case "RATE_LIMITED":
      return `🚫 [${contexto}] Rate limited: ${r.error}${hint ? `\n⏳ Espera ${hint}` : ""}. No cambies de backend.`;
    case "PLATFORM_BLOCKED":
      return `🛑 [${contexto}] Plataforma bloquea: ${r.error}. Usuario resuelve en página oficial. No cambies cuentas ni backends.`;
    case "BUSY":
      return `⏳ [${contexto}] Agent-Reach ocupado: ${r.error}. Reintenta en un momento; no cierres ventanas ni cambies perfiles.`;
    case "NOT_FOUND":
      return `🔍 [${contexto}] No encontrado: ${r.error}. Verifica el enlace o ID.`;
    case "BAD_INPUT":
      return `❌ [${contexto}] Entrada inválida: ${r.error}. Usa \`agent-reach channels\` para ver uso.`;
    case "BAD_OUTPUT":
      return `📦 [${contexto}] Respuesta inválida del CLI (¿versión < 1.6?): ${r.error}.`;
    default:
      return `❓ [${contexto}] Error: ${r.error}${code ? ` (${code})` : ""}${motivo ? ` · motivo: ${motivo}` : ""}${hint ? `\n💡 ${hint}` : ""}`;
  }
}

// ══════════════════════════════════════════════════════════════════════
// 7. FLUJO COMPLETO DE EJEMPLO: INVESTIGAR UN TEMA
// ══════════════════════════════════════════════════════════════════════

interface ResultadoInvestigacion {
  termino: string;
  busqueda: IntegrationResult;
  lecturas: Array<{ url: string; resultado: IntegrationResult }>;
  resumen: string;
}

async function investigarTema(termino: string, urlsProfundizar: string[] = []): Promise<ResultadoInvestigacion> {
  console.log(`\n🔬 Iniciando investigación: "${termino}"`);

  // 1. Verificar salud
  const salud = await verificarSalud();
  if (!salud.ok) {
    return {
      termino,
      busqueda: { ok: false, error: salud.error! },
      lecturas: [],
      resumen: `❌ Agent-Reach no disponible: ${salud.error}`,
    };
  }
  console.log(`✅ Agent-Reach v${salud.version} listo`);

  // 2. Búsqueda inicial
  const busqueda = await buscarEnWeb(termino, 8);
  const errBusqueda = manejarError(busqueda, "búsqueda");
  if (errBusqueda) console.warn(errBusqueda);

  // 3. Leer URLs para profundizar (máx 3 para no saturar)
  const lecturas: ResultadoInvestigacion["lecturas"] = [];
  for (const url of urlsProfundizar.slice(0, 3)) {
    const r = await leerPagina(url);
    const err = manejarError(r, `lectura ${url}`);
    if (err) console.warn(err);
    lecturas.push({ url, resultado: r });
    // Pequeña pausa entre lecturas del mismo canal (Agent-Reach exige 10s entre búsquedas)
    await new Promise((r) => setTimeout(r, 500));
  }

  // 4. Construir resumen en Markdown
  const partes: string[] = [`# Investigación: ${termino}\n`];

  if (busqueda.ok && busqueda.data?.content) {
    partes.push("## Resultados de búsqueda\n");
    partes.push(busqueda.data.content as string);
  }

  for (const { url, resultado } of lecturas) {
    if (resultado.ok && resultado.data?.content) {
      partes.push(`\n## Lectura: ${url}\n`);
      partes.push(resultado.data.content as string);
    }
  }

  const resumen = partes.join("\n---\n");

  return { termino, busqueda, lecturas, resumen };
}

// ══════════════════════════════════════════════════════════════════════
// 8. EJEMPLO ESPECÍFICO: YOUTUBE + GITHUB
// ══════════════════════════════════════════════════════════════════════

async function ejemploYouTubeGitHub(): Promise<void> {
  console.log("\n🎬 Ejemplo YouTube + GitHub\n");

  // YouTube
  const yt = await transcribirYouTube("https://youtu.be/dQw4w9WgXcQ");
  const errYT = manejarError(yt, "YouTube");
  if (errYT) console.warn(errYT);
  else if (yt.ok) console.log("✅ Transcripción:", (yt.data as { content: string }).content.slice(0, 200) + "...");

  // GitHub
  const gh = await leerGitHub("Panniantong/Agent-Reach");
  const errGH = manejarError(gh, "GitHub");
  if (errGH) console.warn(errGH);
  else if (gh.ok) console.log("✅ GitHub:", (gh.data as { content: string }).content.slice(0, 200) + "...");
}

// ══════════════════════════════════════════════════════════════════════
// 9. EJECUCIÓN DEMO (solo si se ejecuta directamente)
// ══════════════════════════════════════════════════════════════════════

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    console.log("═══════════════════════════════════════");
    console.log("  Agent-Reach — Ejemplo para el Enjambre");
    console.log("═══════════════════════════════════════\n");

    // Demo 1: Investigación completa
    const inv = await investigarTema("StarSeed OS arquitectura descentralizada", [
      "https://starseed-os.vercel.app",
      "https://github.com/StarSeedSystem/starseed-system",
    ]);
    console.log("\n📋 RESUMEN:\n", inv.resumen.slice(0, 1500) + (inv.resumen.length > 1500 ? "..." : ""));

    // Demo 2: YouTube + GitHub
    await ejemploYouTubeGitHub();

    console.log("\n✅ Ejemplo completado");
  })().catch((e) => {
    console.error("❌ Error en demo:", e);
    process.exit(1);
  });
}

export {
  verificarSalud,
  buscarEnWeb,
  leerPagina,
  transcribirYouTube,
  leerGitHub,
  manejarError,
  investigarTema,
  ejemploYouTubeGitHub,
};