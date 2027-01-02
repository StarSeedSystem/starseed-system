"use client";

/**
 * Bots de Astraura · RETIRAR lo que un bot dejó puesto (BOT0102 · architecture/astraura-bots.md §6).
 * `deshacer()` devuelve `{retirar: id}` para lo que no tiene acción inversa; el id lleva delante de qué se trata
 * (`mensaje:`, `tarea:`, `memoria:`, `pagina:`, `ruta:`); sin prefijo es una capa de la pantalla.
 */
import { capasPanelAhora, retirarCapaPanel, type DepsEjecutor } from "./ejecutor-acciones";

export type ResultadoRetirar = { ok: boolean; motivo: string };
const no = (motivo: string): ResultadoRetirar => ({ ok: false, motivo });
const si = (motivo: string): ResultadoRetirar => ({ ok: true, motivo });

export async function retirarDelOs(id: string, dep?: Pick<DepsEjecutor, "router">): Promise<ResultadoRetirar> {
  const i = id.indexOf(":");
  const clase = i > 0 ? id.slice(0, i) : "capa";
  const resto = i > 0 ? id.slice(i + 1) : id;
  try {
    switch (clase) {
      case "mensaje": {
        const { softDeleteMessage } = await import("@/lib/messages/dm");
        return (await softDeleteMessage(resto)) ? si("Mensaje retirado del chat.") : no("No pude retirar el mensaje.");
      }
      case "tarea": {
        const { quitar } = await import("./almacen-tareas");
        const [botId, tareaId] = JSON.parse(resto) as [string, string];
        return quitar(botId, tareaId) ? si("Tarea retirada.") : no("Esa tarea ya no está.");
      }
      case "memoria": {
        const { deleteMemory, getMemory } = await import("@/lib/memory-vault");
        if (!getMemory(resto)) return no("Ese recuerdo ya no está.");
        deleteMemory(resto);
        return si("Recuerdo borrado de tu bóveda.");
      }
      case "pagina": {
        const { entradasPagina } = await import("./acciones-contenido");
        const { deshacerEntrada } = await import("@/lib/genesis/aplicar");
        const { puertosDelOs } = await import("@/lib/genesis/puertos-os");
        const { leerHistorial, marcarDeshecha } = await import("@/lib/genesis/historial");
        const entrada = entradasPagina.get(resto) ?? (await leerHistorial({ tipo: "persona" })).entradas.find((e) => e.id === resto);
        if (!entrada) return no("No encuentro ese cambio en el historial de Genesis.");
        const r = await deshacerEntrada(entrada, puertosDelOs());
        if (!r.ok) return no(r.motivo);
        entradasPagina.delete(resto);
        await marcarDeshecha(entrada, r.resultado).catch(() => undefined);
        return si(r.resultado);
      }
      case "ruta":
        if (!dep) return no("No puedo navegar desde aquí.");
        dep.router.push(resto);
        return si("De vuelta donde estabas.");
      default:
        if (!capasPanelAhora().some((c) => c.id === id)) return no("Esa capa ya no está en la pantalla.");
        retirarCapaPanel(id);
        return si("Capa retirada de la pantalla.");
    }
  } catch {
    return no("No pude retirarlo: ocurrió un error inesperado.");
  }
}
