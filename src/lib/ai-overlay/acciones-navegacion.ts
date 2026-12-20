// src/lib/ai-overlay/acciones-navegacion.ts
/**
 * Lógica pura de navegación para AI Overlay
 * Extraída de src/components/hermes/ai-overlay.tsx
 * 
 * Reglas:
 * - NAVEGACION: menciona ruta → navega a ruta
 * - CALCARDARIO: menciona "calendario" o "sincrómetro" → abre /calendario
 * 
 * Fuente: TAREA CAL1218J-d2, parte 2 de 3
 */

export interface RutaNavegacion {
  match: RegExp;
  path: string;
  label: string;
}

export const RUTAS_NAVIGACION: RutaNavegacion[] = [
  { match: /\b(dashboard|inicio|tablero)\b/, path: '/dashboard', label: 'Dashboard' },
  { match: /\b(hub)\b/, path: '/hub', label: 'Hub' },
  { match: /\b(cerebro|grafica viva|memoria viva)\b/, path: '/network/graph', label: 'Cerebro' },
  { match: /\b(ai studio|estudio.*ia|pagina.*ia|agente)\b/, path: '/agent', label: 'Astraura AI' },
  { match: /\b(ajustes|configuracion|settings)\b/, path: '/settings', label: 'Ajustes' },
  { match: /\b(biblioteca|library)\b/, path: '/library', label: 'Biblioteca' },
  { match: /\b(notificaciones|notificacion)\b/, path: '/notifications', label: 'Notificaciones' },
  { match: /\b(perfil|profile)\b/, path: '/profile/starseeduser', label: 'Perfil' },
  { match: /\b(red|network|nodos)\b/, path: '/network', label: 'La Red' },
  { match: /\b(sincr[oó]*n?[oó]*t?metro|syncrometro|sincrometro|syncrotema|sincrotema|calendario)\b/, path: '/calendario', label: 'Calendario' },
  { match: /\b(ai\.setup|setup\.ia|sentidos|mcps?)\b/, path: '/ai-setup', label: 'IA · Setup' },
];

const VERBOS_NAVEGACION = /(?:^|\b)(abre|ve\s*a|navega|lleva|ir\s*a|llevame|ll[eé]vame)/;

export function detectarNavegacion(texto: string): { path: string; label: string } | null {
  const t = texto.toLowerCase().trim();
  if (!VERBOS_NAVEGACION.test(t)) return null;
  
  for (const r of RUTAS_NAVIGACION) {
    if (r.match.test(t)) {
      return { path: r.path, label: r.label };
    }
  }
  return null;
}