// ══════════════════════════════════════════════════════════════════════
// Agent Reach — Manejo de Errores del CLI (usa módulo swarm)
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
import {
  manejarErrorReach,
  ejecutarConReintentos,
  ERRORES_CLI,
} from "@/lib/integrations/clients/agent-reach-swarm";

const cfg: IntegrationConfig = {};

/**
 * Ejemplos de manejo específico por capacidad.
 */

async function ejemploBusquedaConManejo() {
  console.log("🔍 Búsqueda web con manejo de errores...");

  const resultado = await ejecutarConReintentos(
    () => web_search(cfg, { q: "test", limit: 5 }),
    3,
    (i, msg) => console.log(`  Intento ${i}: ${msg}`)
  );

  if (resultado.ok) {
    console.log("✅ Éxito:", resultado.data?.items?.length, "resultados");
  } else {
    console.log("❌ Falló tras reintentos:", resultado.error);
    console.log("   Código:", (resultado.data as any)?.code);
    console.log("   Hint:", (resultado.data as any)?.hint);
  }
}

async function ejemploLecturaConValidacion() {
  console.log("\n📖 Lectura web con validación de URL...");

  // URL inválida (localhost bloqueado por SSRF)
  const invalida = await read_web(cfg, { url: "http://localhost:9002/api/mando/estado" });
  console.log("  URL local:", invalida.ok ? "✅ (inesperado)" : `❌ ${invalida.error}`);

  // URL con credenciales (bloqueado)
  const conCred = await read_web(cfg, { url: "https://user:pass@example.org/" });
  console.log("  Con credenciales:", conCred.ok ? "✅ (inesperado)" : `❌ ${conCred.error}`);

  // URL válida
  const valida = await read_web(cfg, { url: "https://example.org" });
  console.log("  URL válida:", valida.ok ? "✅" : `❌ ${valida.error}`);
}

async function ejemploYouTubeSinSubtitulos() {
  console.log("\n▶️ YouTube sin subtítulos disponibles...");

  const resultado = await read_youtube(cfg, { url: "https://youtu.be/video_sin_subs" });
  if (!resultado.ok) {
    const code = (resultado.data as any)?.code;
    if (code === "NOT_FOUND" || code === "UPSTREAM_BROKEN") {
      console.log("  ℹ️ Sin subtítulos: el video no los tiene o la herramienta falló");
      console.log("  💡 Alternativa: usar `agent-reach youtube transcribe <url>` si hay key de Groq/OpenAI");
    }
  }
}

async function ejemploGitHubPrivado() {
  console.log("\n🐙 GitHub repo privado (sin token)...");

  const resultado = await read_github(cfg, { url: "https://github.com/usuario/repo-privado" });
  if (!resultado.ok) {
    const code = (resultado.data as any)?.code;
    if (code === "NEED_SETUP" || code === "NEED_LOGIN") {
      console.log("  🔐 Repo privado: requiere token de GitHub");
      console.log("  💡 Configurar: `agent-reach configure github-token`");
    }
  }
}

async function ejemploHealthCheck() {
  console.log("\n🏥 Health check interpretando respuesta...");

  // CLI presente
  const sano = interpretarSalud({ ok: true, service: "starseed-agent-reach-proxy", version: "1.6.0" });
  console.log("  CLI presente:", sano.ok, sano.data?.version);

  // CLI ausente
  const enfermo = interpretarSalud({ ok: false, version: null });
  console.log("  CLI ausente:", enfermo.ok, enfermo.error);

  // Respuesta nula
  const nulo = interpretarSalud(null);
  console.log("  Nulo:", nulo.ok, nulo.error);
}

async function ejemploManejarErrorReach() {
  console.log("\n🔄 Demostración de manejarErrorReach...");

  // Éxito
  const exito: IntegrationResult = { ok: true, data: { content: "ok", items: [] } };
  console.log("  Éxito:", manejarErrorReach(exito));

  // NEED_LOGIN_BLOQUEADO (R1)
  const bloqueado: IntegrationResult = {
    ok: false,
    error: "Canal con sesión apagado (R1)",
    data: { motivo: "NEED_LOGIN_BLOQUEADO" },
  };
  console.log("  R1 bloqueado:", manejarErrorReach(bloqueado));

  // RATE_LIMITED
  const rateLimited: IntegrationResult = {
    ok: false,
    error: "Rate limited",
    data: { code: "RATE_LIMITED", hint: "retry_after_seconds: 60" },
  };
  console.log("  Rate limited:", manejarErrorReach(rateLimited));

  // PLATFORM_BLOCKED
  const blocked: IntegrationResult = {
    ok: false,
    error: "Blocked",
    data: { code: "PLATFORM_BLOCKED" },
  };
  console.log("  Platform blocked:", manejarErrorReach(blocked));

  // Código desconocido
  const unknown: IntegrationResult = {
    ok: false,
    error: "Unknown",
    data: { code: "UNKNOWN_CODE" },
  };
  console.log("  Unknown code:", manejarErrorReach(unknown));
}

async function main() {
  console.log("═══════════════════════════════════════════");
  console.log("  Agent Reach — Manejo de Errores");
  console.log("═══════════════════════════════════════════\n");

  await ejemploBusquedaConManejo();
  await ejemploLecturaConValidacion();
  await ejemploYouTubeSinSubtitulos();
  await ejemploGitHubPrivado();
  await ejemploHealthCheck();
  await ejemploManejarErrorReach();

  console.log("\n✨ Manejo de errores completado");
}

main().catch(console.error);