/**
 * Panel del canal «Contactos y difusión» en MetaGenesis.
 * Muestra listas con vínculos por estado, notas activas y borradores para aprobar.
 * Usa las mismas acciones que /api/mando/alcance (editar, aprobar-texto, enviar, suprimir, marcar).
 * ─────────────────────────────────────────────────────────────────────────────
 * Ruta SOLO LOCAL (guardianMando): en producción responde 404.
 */
import { PanelChatEspecializado } from "@/components/mando/panel-chat-especializado";

export function PanelContactosCanal() {
  return <PanelChatEspecializado canal="contactos" modo="completo" />;
}