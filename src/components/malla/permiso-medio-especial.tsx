"use client";

/**
 * permiso-medio-especial — permiso para UN solo envío por onda corta o satélite (DSM1222I · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * El planificador nunca elige solo estos medios (`norma-medio.ts`). Este diálogo explica qué pasa y
 * devuelve las `normasAutorizadas` del dato que se preguntó, junto con su `id`: quien lo usa las pone en
 * los ajustes de ESE plan y las suelta. Aquí no se guarda nada y, a propósito, no hay opción «recordar».
 * Permitir no es entregar: el resultado del envío lo dice el recibo del otro aparato.
 */

import { useEffect, useRef } from "react";
import { RadioTower, Satellite } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { motivoNorma } from "@/lib/malla/conectores/norma-medio";
import type { DatoVia } from "@/lib/malla/conectores/planificador-vias";
import type { NormaMedio } from "@/lib/malla/conectores/tipos";

export type NormaEspecial = Exclude<NormaMedio, "libre">;

export interface SolicitudMedioEspecial {
  /** Identifica el envío: la respuesta vuelve con él y no puede aplicarse a otro. */
  id: string;
  norma: NormaEspecial;
  dato: DatoVia;
  cifradoEnlace?: EnlaceDisponible["cifrado"];
}

export interface PermisoMedioEspecialProps {
  /** null = no hay nada que preguntar (diálogo cerrado). */
  solicitud: SolicitudMedioEspecial | null;
  /** Se llama una vez por solicitud. Lista vacía = la persona no lo autorizó. */
  alDecidir: (id: string, normasAutorizadas: NormaMedio[]) => void;
}

const TEXTOS: Record<NormaEspecial, { titulo: string; aviso: string; detalle: string; permitir: string }> = {
  radioaficion: {
    titulo: "¿Enviar por onda corta?",
    aviso: "Sale en claro para cualquiera y necesitas licencia.",
    detalle: "Es una banda de radioaficionado: la norma prohíbe cifrar y quien escuche puede leerlo.",
    permitir: "Tengo licencia: permitir este envío",
  },
  satelite: {
    titulo: "¿Enviar por satélite?",
    aviso: "Este mensaje se paga.",
    detalle: "Lo cobra tu servicio de satélite. StarSeed no conoce el precio: consulta tu tarifa antes de seguir.",
    permitir: "Pagar y permitir este envío",
  },
};

export function PermisoMedioEspecial({ solicitud, alDecidir }: PermisoMedioEspecialProps) {
  // Solo en memoria: evita que un doble toque decida (y pague) dos veces el mismo envío.
  const decidida = useRef<string | null>(null);
  const permitida = useRef(false);
  useEffect(() => {
    permitida.current = false;
    if (!solicitud) decidida.current = null;
  }, [solicitud]);

  if (!solicitud) return null;
  const { id, norma, dato, cifradoEnlace } = solicitud;
  const textos = TEXTOS[norma];
  // Lo que ni con permiso puede salir (dato privado o enlace cifrado por radioafición).
  const impedimento = motivoNorma(norma, dato.privacidad, cifradoEnlace, [norma]);
  const Icono = norma === "satelite" ? Satellite : RadioTower;

  // Todo cierre pasa por aquí: el botón de permitir lo marca antes; cancelar y Escape no.
  const alCerrar = (abierto: boolean) => {
    if (abierto || decidida.current === id) return;
    decidida.current = id;
    alDecidir(id, permitida.current && !impedimento ? [norma] : []);
  };

  return (
    <AlertDialog open onOpenChange={alCerrar}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Icono className="h-5 w-5 shrink-0 text-amber-500" aria-hidden />
            {textos.titulo}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p className="font-medium text-foreground">{textos.aviso}</p>
              <p>{textos.detalle}</p>
              {impedimento ? (
                <p className="text-destructive">No se puede enviar por aquí. Motivo: {impedimento}.</p>
              ) : (
                <p>El permiso vale solo para este envío y no se guarda. Permitirlo no asegura que llegue.</p>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="cursor-pointer">No usar este medio</AlertDialogCancel>
          {!impedimento && (
            <AlertDialogAction className="cursor-pointer" onClick={() => { permitida.current = true; }}>
              {textos.permitir}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
