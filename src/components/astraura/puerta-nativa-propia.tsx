"use client";

/**
 * PUERTA NATIVA PROPIA (FF1221N1 · FFS1221-09/10/11)
 * ─────────────────────────────────────────────────────────────────────────────
 * El interruptor de Ajustes → Astraura → Control directo que deja a Astraura actuar en ESTE aparato
 * (fuera de StarSeed OS). Apagado de fábrica. Encenderlo no lo decide esta página: Rust enseña un
 * diálogo NATIVO del sistema y solo con su «Sí» se enciende (ninguna otra neurona, voto ni
 * sincronización de cuenta puede hacerlo). Apagarlo es inmediato. Enseña el permiso del sistema y lo
 * que el sistema no sabe decir.
 */

import { useCallback, useEffect, useId, useState } from "react";
import { KeyRound, MonitorSmartphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { SIN_PUERTA, invocadorTauri, leerEstadoPuertaPropia, ponerPuertaPropia, type EstadoPuertaPropia, type Invocar } from "@/lib/control-directo/puerta-propia";

const PERMISO_POR_MOTOR: Record<string, string> = {
  "macos-cgevent": "Accesibilidad de macOS (Ajustes del Sistema → Privacidad y seguridad → Accesibilidad → StarSeed OS)",
  "android-accesibilidad": "Servicio de accesibilidad de StarSeed en Android",
  "windows-sendinput": "Entrada de Windows",
  "linux-xtest": "Entrada de X11 (XTEST)",
};

const MOTIVO_NO: Record<string, string> = {
  "no-confirmada": "No se encendió: dijiste que no en el diálogo del sistema.",
  "sesion-remota-viva": "No se enciende mientras otra neurona controla este aparato. Cierra ese control y vuelve a probar.",
  "solo-app-nativa": "Solo se puede encender dentro de la app nativa de StarSeed OS.",
};

export interface PuertaNativaPropiaProps {
  /** Para pruebas: el `invoke` de Tauri (por defecto, el de la app nativa; `null` = navegador). */
  invocar?: Invocar | null;
}

export function PuertaNativaPropia({ invocar }: PuertaNativaPropiaProps) {
  const inv = invocar === undefined ? invocadorTauri() : invocar;
  const [estado, setEstado] = useState<EstadoPuertaPropia>(SIN_PUERTA);
  const [ocupada, setOcupada] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const idExplica = useId();

  const recargar = useCallback(async () => setEstado(await leerEstadoPuertaPropia(inv)), [inv]);
  useEffect(() => {
    void recargar();
  }, [recargar]);

  const encendida = estado.concedida && !estado.parada;
  const cambiar = async () => {
    if (!inv || ocupada) return;
    setOcupada(true);
    setAviso(encendida ? null : "Confirma en el diálogo del sistema…");
    const r = await ponerPuertaPropia(!encendida, inv);
    if (r.ok) {
      setEstado(r.estado);
      setAviso(null);
    } else {
      setAviso(MOTIVO_NO[r.motivo] ?? "No se pudo cambiar la puerta en este aparato.");
      await recargar();
    }
    setOcupada(false);
  };

  const permiso = PERMISO_POR_MOTOR[estado.motor] ?? "Permiso del sistema";
  return (
    <div data-testid="puerta-nativa-propia" className="space-y-2">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <span className="flex items-center gap-2 font-medium">
          <MonitorSmartphone className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
          Puerta nativa propia
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={encendida}
          aria-label="Puerta nativa propia"
          aria-describedby={idExplica}
          disabled={!inv || !estado.soporte || ocupada}
          onClick={() => void cambiar()}
          className={cn(
            "relative h-7 w-12 shrink-0 rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 disabled:cursor-not-allowed disabled:opacity-50",
            encendida ? "border-cyan-400/70 bg-cyan-400/40" : "border-white/20 bg-white/5",
          )}
        >
          <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all", encendida ? "left-6" : "left-0.5")} aria-hidden="true" />
        </button>
      </div>
      <div id={idExplica} className="space-y-1 text-xs opacity-85">
        <p>
          Encendida, Astraura puede mover el puntero, hacer clic, desplazar, pulsar teclas, escribir texto y abrir apps o enlaces en ESTE aparato,
          fuera de StarSeed OS, solo cuando se lo pides y después de pasar su compuerta de seguridad. Apagada (así viene), no toca nada fuera de StarSeed OS.
        </p>
        <p className="flex items-start gap-1.5">
          <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Nunca escribe en un campo de contraseña ni lee lo que hay en él; si el sistema no sabe si lo es, no escribe. Con la pantalla bloqueada no hace nada.
        </p>
        <p>
          Al encenderla, el sistema te pregunta en un diálogo propio: esta página no puede contestar por ti. Es un ajuste de este aparato: no viaja con tu cuenta
          y ninguna otra neurona puede encenderlo.
        </p>
      </div>

      {!inv ? (
        <p className="text-xs text-amber-300">Solo en la app nativa de StarSeed OS.</p>
      ) : !estado.soporte ? (
        <p className="text-xs text-amber-300">Este sistema todavía no tiene motor para la puerta propia: nada se finge.</p>
      ) : (
        <ul className="space-y-1 text-xs" aria-label="Estado de la puerta nativa propia">
          <li>
            {permiso}:{" "}
            {estado.permisoSistema === true ? (
              <span className="text-emerald-300">concedido</span>
            ) : estado.permisoSistema === false ? (
              <span className="text-amber-300">falta (dalo tú en el sistema; StarSeed no lo pide por ti)</span>
            ) : (
              <span className="opacity-75">el sistema no lo dice</span>
            )}
          </li>
          <li>
            Pausa al tocar el ratón o el teclado y Esc dos veces para:{" "}
            {estado.vigia ? <span className="text-emerald-300">activas</span> : <span className="text-amber-300">este sistema aún no las detecta</span>}
          </li>
          {estado.parada && <li className="text-amber-300">Parada con Esc dos veces: vuelve a encenderla para seguir.</li>}
          {estado.pausaMs != null && <li>En pausa por tu entrada ({Math.ceil(estado.pausaMs / 1000)} s).</li>}
        </ul>
      )}
      {aviso && (
        <p role="status" className="text-xs text-amber-300">
          {aviso}
        </p>
      )}
    </div>
  );
}

export default PuertaNativaPropia;
