// ══════════════════════════════════════════════════════════════════════
// Agent Reach — Integración en Tareas del Enjambre (usa módulo swarm)
// ══════════════════════════════════════════════════════════════════════

import type { IntegrationConfig } from "@/lib/integrations/types";
import {
  verificarDisponibilidad,
  workerReach,
  formatearParaIntegracion,
  type TareaReach,
} from "@/lib/integrations/clients/agent-reach-swarm";

// Configuración que recibe el agente del enjambre (inyectada por el orquestador)
const cfg: IntegrationConfig = {};

/**
 * Ejemplo de uso: cola de tareas típica del enjambre.
 */
async function ejemploColaEnjambre() {
  const cola: TareaReach[] = [
    { tipo: "busqueda", consulta: "StarSeed OS arquitectura descentralizada", limite: 3, fuentes: ["web", "github"] },
    { tipo: "lectura", url: "https://starseed-os.vercel.app" },
    { tipo: "youtube", url: "https://youtu.be/VIDEO_ID_EJEMPLO", accion: "subtitle" },
    { tipo: "busqueda", consulta: "rust async patterns", limite: 5, fuentes: ["web", "v2ex"] },
  ];

  const resultados = await workerReach(cfg, cola, (hechas, total, tarea) => {
    console.log(`📋 Progreso: ${hechas}/${total} — ${tarea.tipo}`);
  });

  console.log("\n📊 Resumen:");
  resultados.forEach((r, i) => {
    console.log(`  ${i + 1}. ${r.ok ? "✅" : "❌"} ${r.tarea.tipo} — ${r.ok ? `${r.items?.length || 0} items` : r.error}`);
  });
}

async function main() {
  console.log("═══════════════════════════════════════════");
  console.log("  Agent Reach — Integración Enjambre");
  console.log("═══════════════════════════════════════════\n");

  // Verificar disponibilidad primero
  const { disponible, version, error } = await verificarDisponibilidad(cfg);
  if (!disponible) {
    console.log("❌ Agent Reach no disponible:", error);
    console.log("   (Ejemplo continúa con mocks en tests)");
  } else {
    console.log(`✅ Agent Reach v${version} listo`);
  }

  await ejemploColaEnjambre();

  // Demo de formateo
  console.log("\n📝 Formato para integración:");
  const demo = await workerReach(cfg, [
    { tipo: "busqueda", consulta: "test", limite: 1 },
  ]);
  console.log(formatearParaIntegracion(demo));

  console.log("\n✨ Integración enjambre completada");
}

main().catch(console.error);