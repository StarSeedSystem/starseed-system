/**
 * VPN1224B · La VPN de todo el aparato, puesta por la propia app de StarSeed OS: en Android con la biblioteca libre de WireGuard
 * que lleva dentro, en Linux con la VPN del sistema y en Mac y Windows con su propio motor. Aquí solo se le habla a la app
 * (`vpn_aparato.rs`); el archivo con la clave se le entrega una vez y no vuelve. Contrato: `architecture/vpn-y-malla-1223.md`.
 */

import { marcarPermisoEnMarcha } from "@/lib/nativa/permisos-cadena";
import { puenteNativo } from "@/lib/nativa/puente";
import type { SistemaVpn } from "./vpn-sistema";

export type FaseVpnAparato = "sin-poner" | "apagada" | "conectando" | "encendida" | "error";

export interface EstadoVpnAparato {
  plataforma: string;
  disponible: boolean;
  /** Por qué no, ya escrito para la persona. */
  motivo: string | null;
  nombre: string | null;
  fase: FaseVpnAparato;
  /** Se enciende sola al arrancar. En Android lo decide la persona en los ajustes del sistema y aquí no se sabe. */
  automatica: boolean;
  recibidos: number | null;
  enviados: number | null;
  error: string | null;
  /** Mac y Windows: la parte instalada con permiso de administrador es de otra versión de la app. */
  vieja: boolean;
  /** Android: si el sistema ya dejó a la app poner su VPN. Los demás no lo dicen. */
  permiso?: "concedido" | "no-concedido" | null;
}

export interface VpnAparato {
  /** null: en la web, o una app que todavía no la trae. */
  ver(): Promise<EstadoVpnAparato | null>;
  /** Lanza un Error con el motivo. */
  orden(orden: "guardar" | "encender" | "apagar" | "quitar" | "automatica" | "actualizar", datos?: Record<string, unknown>): Promise<EstadoVpnAparato>;
  /** Android: la pantalla del sistema donde se deja siempre encendida. */
  ajustesDelSistema(): Promise<boolean>;
}

export const vpnAparato: VpnAparato = {
  async ver() {
    const p = puenteNativo();
    if (!p.disponible) return null;
    const r = await p.llamar<EstadoVpnAparato>("vpn_aparato_estado");
    return r.ok ? (r.valor ?? null) : null;
  },
  async orden(orden, datos) {
    // Al encenderla, Android abre su pregunta por encima de la app: que un cambio de versión no la cierre a mitad (PIN1224C).
    if (orden === "encender") marcarPermisoEnMarcha(Date.now());
    try {
      const r = await puenteNativo().llamar<EstadoVpnAparato>(`vpn_aparato_${orden}`, datos);
      if (!r.ok || !r.valor) throw new Error((!r.ok && r.motivo) || "La app no contestó.");
      return r.valor;
    } finally {
      if (orden === "encender") marcarPermisoEnMarcha(null);
    }
  },
  async ajustesDelSistema() {
    // Solo abre la pantalla: la marca se queda y caduca sola, porque la persona sigue allí cuando esto ya ha contestado.
    marcarPermisoEnMarcha(Date.now());
    const { ok } = await puenteNativo().llamar("permisos_sistema_abrir", { id: "vpn-ajustes" });
    if (!ok) marcarPermisoEnMarcha(null);
    return ok;
  },
};

const SISTEMA: Record<string, SistemaVpn> = { android: "android", ios: "iphone", macos: "mac", windows: "windows", linux: "linux" };
export const sistemaDe = (e: EstadoVpnAparato | null): SistemaVpn | null => (e && SISTEMA[e.plataforma]) ?? null;
