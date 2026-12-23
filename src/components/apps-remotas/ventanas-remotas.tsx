"use client";
// (UNI1223A) Las ventanas de otras neuronas abiertas en este aparato. Se monta una vez con la malla; el
// lanzador las pide con `abrirAppRemota`. Cada una lleva su sesión: pedir, esperar el «Prestar» del otro
// aparato, ver y usar, y cortar.
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Loader2, MonitorSmartphone, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OSWindow } from "@/components/dashboard/apps/os-window";
import { abrirSesionRemota, type EstadoSesionRemota, type SesionRemota } from "@/lib/apps-remotas/sesion-cliente";
import {
  abrirAppRemota, alCambiarVentanas, cerrarVentanaRemota, ventanasRemotas, ventanasRemotasEnServidor, type VentanaRemotaAbierta,
} from "@/lib/apps-remotas/ventanas-abiertas";
import { getSharedMesh } from "@/lib/network/lan-sync";
import { useMallaNeuronasEstado } from "@/lib/network/malla-neuronas";
import VentanaRemota from "./ventana-remota";

const SIN_MALLA: EstadoSesionRemota = { fase: "terminada", motivo: "Este aparato no está conectado a tus otras neuronas.", aviso: null, fotograma: null };

function VentanaDeNeurona({ v }: { v: VentanaRemotaAbierta }) {
  const [sesion, setSesion] = useState<SesionRemota | null>(null);
  const [estado, setEstado] = useState<EstadoSesionRemota>({ fase: "pidiendo", motivo: null, aviso: null, fotograma: null });
  const { misDispositivos } = useMallaNeuronasEstado();
  const latencia = misDispositivos.find((d) => d.syncDeviceId === v.destino)?.enlace.latenciaMs ?? null;

  useEffect(() => {
    const mesh = getSharedMesh();
    if (!mesh) { setEstado(SIN_MALLA); return; }
    // Id propio por intento: React puede montar dos veces y el otro aparato no debe confundirlos.
    const s = abrirSesionRemota(mesh, { destino: v.destino, app: v.app, id: `${v.id}-${Math.random().toString(36).slice(2, 8)}` });
    setSesion(s);
    setEstado(s.estado());
    const baja = s.alCambiar(() => setEstado(s.estado()));
    return () => { baja(); s.cortar(); };
  }, [v]);

  const cerrar = () => cerrarVentanaRemota(v.id);
  return (
    <OSWindow title={v.app} subtitle={`En ${v.neurona}`} icon={MonitorSmartphone} accent="#7dd3fc" onClose={cerrar}>
      {estado.fase === "abierta" && sesion ? (
        <VentanaRemota
          fotograma={estado.fotograma}
          app={v.app}
          prestador={v.neurona}
          sesionId={sesion.id}
          enviar={sesion.enviar}
          alCortar={cerrar}
          latenciaMs={latencia}
          aviso={estado.aviso}
        />
      ) : (
        <div role="status" className="absolute inset-0 grid place-items-center p-8 text-center">
          <div className="max-w-sm space-y-4">
            {estado.fase === "terminada" ? (
              <>
                <p className="text-sm text-muted-foreground">{estado.motivo}</p>
                <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => abrirAppRemota({ destino: v.destino, neurona: v.neurona, app: v.app })}>
                  <RotateCcw className="size-4" aria-hidden /> Volver a pedir
                </Button>
              </>
            ) : (
              <>
                <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">Ve a {v.neurona} y pulsa «Prestar» en el aviso que acaba de salir.</p>
              </>
            )}
          </div>
        </div>
      )}
    </OSWindow>
  );
}

export function VentanasRemotas() {
  const abiertas = useSyncExternalStore(alCambiarVentanas, ventanasRemotas, ventanasRemotasEnServidor);
  if (abiertas.length === 0) return null;
  return createPortal(<>{abiertas.map((v) => <VentanaDeNeurona key={v.id} v={v} />)}</>, document.body);
}

export default VentanasRemotas;
