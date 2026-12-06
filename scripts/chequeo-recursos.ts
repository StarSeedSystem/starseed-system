/**
 * Script de chequeo de recursos del sistema (capacidad-1002).
 * Recolecta y muestra métricas de memoria, disco, procesos y hardware.
 * Sin acceso a red, sin variables de entorno con credenciales.
 *
 * Uso: npx tsx scripts/chequeo-recursos.ts
 */
import { generarReporteCapacidad } from "../src/lib/recursos";

function imprimirTitulo(titulo: string, ancho: number = 60): void {
    const borde = "═".repeat(ancho);
    console.log(`\n╔${borde}╗`);
    console.log(`║ ${titulo.padEnd(ancho - 5)} ║`);
    console.log(`╚${borde}╝\n`);
}

function estadoToString(estado: "alto" | "medio" | "bajo" | "crítico" | "suficiente" | "limitado"): string {
    const mapa: Record<string, string> = {
        alto: "✅ Alto",
        medio: "⚠️ Medio",
        bajo: "🔴 Bajo",
        crítico: "❌ Crítico",
        suficiente: "✅ Suficiente",
        limitado: "⚠️ Limitado",
    };
    return mapa[estado] ?? estado;
}

async function main(): Promise<void> {
    console.log("\n📊 REPORTE DE RECURSOS DEL SISTEMA");
    console.log("═".repeat(60));
    console.log(`📅 Medido en: ${new Date().toISOString()}`);
    console.log(`📍 Raíz del proyecto: ${process.cwd()}`);

    try {
        const reporte = await generarReporteCapacidad(process.cwd());

        imprimirTitulo("💾 MEMORIA", 60);
        console.log(`Total:           ${reporte.memoriaGb.toFixed(1)} GB`);
        console.log(`Disponible:      ${reporte.memoriaGb.toFixed(1)} GB (${reporte.usoPct}% usado)`);
        console.log(`Swap usado:      ${reporte.swapUsadoMb ?? 0} MB`);
        console.log(`Estado:          ${estadoToString(reporte.capacidadMemoria)}`);

        imprimirTitulo("💿 DISCO", 60);
        console.log(`Libre:           ${reporte.discoGb.toFixed(1)} GB`);
        console.log(`Usado:           ${(100 - reporte.usoPct).toFixed(0)}% libre`);
        console.log(`Estado:          ${estadoToString(reporte.capacidadDisco)}`);

        imprimirTitulo("🧠 HARDWARE", 60);
        if (reporte.hardwareGb) {
            console.log(`Núcleos lógicos: ${reporte.hardwareGb.nucleosLogicos}`);
            console.log(`Arquitectura:    ${reporte.hardwareGb.arquitectura}`);
            console.log(`Modelo CPU:      ${reporte.hardwareGb.modelo ?? "N/A"}`);
        } else {
            console.log("No se pudo obtener información de hardware.");
        }
        console.log(`Capacidad:       ${estadoToString(reporte.capacidadHardware)}`);

        imprimirTitulo("🚀 PROCESOS DE IA", 60);
        if (reporte.procesosIA.length === 0) {
            console.log("No se detectaron procesos de IA en ejecución.");
        } else {
            console.log(`Encontrados: ${reporte.procesosIA.length}\n`);
            for (const p of reporte.procesosIA) {
                const cpu = p.cpuPct !== null ? p.cpuPct.toFixed(1) : "?";
                const mem = p.memMb !== null ? p.memMb : "?";
                console.log(`  PID ${p.pid}: CPU: ${cpu}%  MEM: ${mem} MB`);
                console.log(`    ${p.comando.slice(0, 80)}${p.comando.length > 80 ? "…" : ""}`);
            }
        }

        imprimirTitulo("📝 SUGERENCIA", 60);
        console.log(reporte.sugerencia);

        console.log("\n" + "═".repeat(60) + "\n");
    } catch (e) {
        console.error("Error al generar el reporte:", e);
        process.exit(1);
    }
}

main();