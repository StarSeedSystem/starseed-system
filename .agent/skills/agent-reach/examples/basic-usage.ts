// ══════════════════════════════════════════════════════════════════════
// Agent Reach — Uso Básico del Cliente TypeScript
// ══════════════════════════════════════════════════════════════════════

import type { IntegrationConfig } from "@/lib/integrations/types";
import {
  web_search,
  read_web,
  read_youtube,
  read_github,
  read_reddit,
  health,
  interpretarRespuestaProxy,
  interpretarSalud,
} from "@/lib/integrations/clients/agent-reach";

// Configuración mínima (en producción viene del contexto de la app)
const cfg: IntegrationConfig = {
  // La configuración real se inyecta desde el contexto de Aurora
};

async function ejemploBusquedaWeb() {
  console.log("🔍 Buscando en la web...");
  const resultado = await web_search(cfg, { q: "StarSeed OS descentralizado", limit: 5 });

  if (resultado.ok) {
    console.log("✅ Contenido:", resultado.data?.content?.slice(0, 200) + "...");
    console.log("📄 Items:", resultado.data?.items?.length);
    resultado.data?.items?.forEach((item, i) => {
      console.log(`  ${i + 1}. ${item.title} — ${item.url}`);
    });
  } else {
    console.error("❌ Error:", resultado.error);
    console.error("🔧 Código:", (resultado.data as any)?.code);
    console.error("💡 Pista:", (resultado.data as any)?.hint);
  }
}

async function ejemploLecturaWeb() {
  console.log("\n📖 Leyendo página web...");
  const resultado = await read_web(cfg, { url: "https://starseed-os.vercel.app" });

  if (resultado.ok) {
    console.log("✅ Contenido:", resultado.data?.content?.slice(0, 300) + "...");
  } else {
    console.error("❌ Error:", resultado.error);
  }
}

async function ejemploYouTube() {
  console.log("\n▶️ Transcripción de YouTube...");
  const resultado = await read_youtube(cfg, { url: "https://youtu.be/dQw4w9WgXcQ" });

  if (resultado.ok) {
    console.log("✅ Transcripción:", resultado.data?.content?.slice(0, 300) + "...");
  } else {
    console.error("❌ Error:", resultado.error);
    console.error("🔧 Código:", (resultado.data as any)?.code);
  }
}

async function ejemploGitHub() {
  console.log("\n🐙 Leyendo GitHub...");
  const resultado = await read_github(cfg, { url: "https://github.com/StarSeedSystem/starseed-system" });

  if (resultado.ok) {
    console.log("✅ Contenido:", resultado.data?.content?.slice(0, 300) + "...");
  } else {
    console.error("❌ Error:", resultado.error);
  }
}

async function ejemploReddit() {
  console.log("\n📮 Leyendo Reddit (requiere STARSEED_AGENT_REACH_LOGIN=1)...");
  const resultado = await read_reddit(cfg, { url: "https://www.reddit.com/r/rust/comments/1abc123" });

  if (resultado.ok) {
    console.log("✅ Contenido:", resultado.data?.content?.slice(0, 300) + "...");
  } else {
    console.error("❌ Error:", resultado.error);
    console.error("🔧 Código:", (resultado.data as any)?.code);
    console.error("📋 Motivo:", (resultado.data as any)?.motivo);
  }
}

async function ejemploHealth() {
  console.log("\n🏥 Health check...");
  const resultado = await health(cfg);

  if (resultado.ok) {
    console.log("✅ Servicio:", resultado.data?.service);
    console.log("📦 Versión:", resultado.data?.version);
  } else {
    console.error("❌ Error:", resultado.error);
  }
}

async function ejemploInterpretarRespuesta() {
  console.log("\n🔄 Interpretando respuestas del proxy...");

  // Simular respuesta exitosa del proxy
  const exito = interpretarRespuestaProxy(200, {
    ok: true,
    content: "# Título\n\nContenido...",
    items: [{ title: "Título", url: "https://ejemplo.com", text: "Contenido..." }],
  });
  console.log("✅ Éxito:", exito.ok, exito.data?.content?.slice(0, 50));

  // Simular fallo del CLI (HTTP 200, ok: false)
  const fallo = interpretarRespuestaProxy(200, {
    ok: false,
    error: "El origen tardó demasiado.",
    codigo: "TIMEOUT",
  });
  console.log("❌ Fallo CLI:", fallo.ok, fallo.error, (fallo.data as any)?.code);

  // Simular 403 NEED_LOGIN_BLOQUEADO (R1)
  const bloqueado = interpretarRespuestaProxy(403, {
    ok: false,
    error: "Canal con sesión apagado (R1): solo canales públicos sin iniciar sesión.",
    motivo: "NEED_LOGIN_BLOQUEADO",
  });
  console.log("🔒 Bloqueado R1:", bloqueado.ok, bloqueado.error, (bloqueado.data as any)?.motivo);

  // Simular binario ausente
  const sinBinario = interpretarRespuestaProxy(200, {
    ok: false,
    error: "agent-reach no está instalado en esta neurona.",
    hint: "Instala Agent-Reach con: uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip",
  });
  console.log("📦 Sin binario:", sinBinario.ok, (sinBinario.data as any)?.hint?.includes("uv tool install"));

  // Cuerpo no JSON
  const basura = interpretarRespuestaProxy(502, null);
  console.log("🗑️ Basura:", basura.ok, basura.error?.includes("502"));
}

async function main() {
  console.log("═══════════════════════════════════════");
  console.log("  Agent Reach — Ejemplos de Uso Básico");
  console.log("═══════════════════════════════════════\n");

  await ejemploBusquedaWeb();
  await ejemploLecturaWeb();
  await ejemploYouTube();
  await ejemploGitHub();
  await ejemploReddit();
  await ejemploHealth();
  await ejemploInterpretarRespuesta();

  console.log("\n✨ Ejemplos completados");
}

main().catch(console.error);