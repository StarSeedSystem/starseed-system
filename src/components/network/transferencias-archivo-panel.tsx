"use client";

/*
 * transferencias-archivo-panel — UI de la transferencia de archivos por la
 * malla P2P (Ola 369): botón «Enviar archivo» por dispositivo, lista de
 * transferencias con progreso/velocidad/cancelar/reintentar, y las tarjetas
 * de ofertas entrantes que esperan Aceptar/Rechazar (política "preguntar").
 *
 * Mobile-first, iconos lucide, cursor-pointer, sin emojis — mismo estilo que
 * `malla-neuronas-panel.tsx`. Solo lectura del motor compartido
 * (`archivos-malla.ts`); no arranca ningún transporte por su cuenta (eso lo
 * hace `iniciarMotorArchivosPorMalla()`, montado por `MallaNeuronasMount`).
 */

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Download, FileText, FolderPlus, Loader2, RotateCw, Send, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/utils/supabase/client";
import { getSharedMesh } from "@/lib/network/lan-sync";
import {
  canalDesdeMesh,
  motorArchivosCompartido,
  registrarArchivoLocalEnBiblioteca,
  useTransferenciasArchivo,
  type EstadoTransferencia,
} from "@/lib/network/archivos-malla";
import { EnviosEntrantes } from "@/components/network/envios-entrantes";
import { CifradoViasArchivo } from "@/components/network/cifrado-vias-archivo"; // MPT1108B

function tamanoLegible(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function velocidadLegible(estado: EstadoTransferencia): string {
  const elapsedS = Math.max(0.4, (estado.actualizadoMs - estado.inicioMs) / 1000);
  const bytesHechos = estado.trozos > 0 ? estado.tamano * (estado.progreso / estado.trozos) : 0;
  return `${tamanoLegible(bytesHechos / elapsedS)}/s`;
}

async function refDeCuentaActual(): Promise<{ kind: "user"; id: string } | null> {
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    return data?.user?.id ? { kind: "user", id: data.user.id } : null;
  } catch {
    return null;
  }
}

/* ─────────────────────────── Botón «Enviar archivo» ─────────────────────────── */

export function EnviarArchivoBoton({ deviceId, etiqueta }: { deviceId: string; etiqueta: string }) {
  const [enviando, setEnviando] = useState(false);

  const onFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const mesh = getSharedMesh();
    if (!mesh) return;
    setEnviando(true);
    try {
      // (2026-10-10) Transporte universal: si este aparato también tiene un enlace directo sin
      // internet abierto, los trozos van por los dos a la vez; si no, el canal de siempre.
      const tu = await import("@/lib/malla/transporte-universal").catch(() => null);
      // (TXP1214B) Con el tamaño del mayor: sin él no se puede estimar la espera ni descartar un enlace que no lo lleva.
      const mayor = Math.max(...Array.from(files, (x) => x.size));
      const elegido = tu ? await tu.canalParaArchivo({ syncDeviceId: deviceId }, mayor).catch(() => null) : null;
      if (elegido?.canal && elegido.sugerenciaCable) toast.message(elegido.sugerenciaCable);
      const canal = elegido?.canal ?? canalDesdeMesh(mesh, deviceId);
      const motor = motorArchivosCompartido();
      const lista = Array.from(files);
      // (ARC1108A) Los que salen juntos son UN envío: el otro aparato los decide en una sola ventana.
      const lote = { id: `lote_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`, total: lista.length };
      for (const file of lista) {
        await motor.enviarArchivo(canal, file, file.name, { tipo: "dispositivo", id: deviceId }, { lote, ...(file.webkitRelativePath ? { ruta: file.webkitRelativePath } : {}) });
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <label
      className={cn(
        "ml-auto flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] transition-colors duration-200",
        enviando
          ? "cursor-wait border-foreground/10 text-foreground/40"
          : "border-foreground/15 bg-foreground/[0.03] text-foreground/70 hover:border-sky-400/40 hover:text-sky-200",
      )}
      title={`Enviar archivo a ${etiqueta}`}
    >
      {enviando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
      Enviar archivo
      <input
        type="file"
        multiple
        className="hidden"
        disabled={enviando}
        onChange={(e) => {
          void onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );
}

/* ─────────────────────────── Lista de transferencias ─────────────────────────── */

function BarraProgreso({ progreso, trozos }: { progreso: number; trozos: number }) {
  const pct = trozos > 0 ? Math.min(100, Math.round((progreso / trozos) * 100)) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
      <div className="h-full rounded-full bg-sky-400/70 transition-all duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
}

function TransferenciaRow({ estado }: { estado: EstadoTransferencia }) {
  const motor = motorArchivosCompartido();
  const [ocupado, setOcupado] = useState(false);
  const enCurso = estado.fase === "esperando-aceptacion" || estado.fase === "transfiriendo" || estado.fase === "verificando";
  const conError = estado.fase === "error" || estado.fase === "rechazada";
  const puedeReintentar = conError && estado.rol === "enviar" && !!motor.archivoDeEnvio(estado.id) && estado.destino?.tipo === "dispositivo" && !!estado.destino.id;

  const blob = estado.rol === "recibir" && estado.fase === "completada" ? motor.blobRecibido(estado.id) : undefined;

  const abrir = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const guardar = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = estado.nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const anadirABiblioteca = async () => {
    if (!blob) return;
    setOcupado(true);
    try {
      const ref = await refDeCuentaActual();
      if (!ref) return;
      await registrarArchivoLocalEnBiblioteca(ref, estado);
    } finally {
      setOcupado(false);
    }
  };
  const reintentar = () => {
    const archivo = motor.archivoDeEnvio(estado.id);
    const mesh = getSharedMesh();
    if (!archivo || !mesh || !estado.destino?.id) return;
    const canal = canalDesdeMesh(mesh, estado.destino.id);
    void motor.enviarArchivo(canal, archivo, estado.nombre, estado.destino, { idTransferencia: estado.id });
  };

  return (
    <div className="space-y-1 rounded-xl border border-foreground/10 bg-foreground/[0.03] p-2.5">
      <div className="flex items-center gap-2">
        <FileText className="h-3.5 w-3.5 shrink-0 text-foreground/50" />
        <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground">{estado.nombre}</span>
        <Badge variant="outline" className="shrink-0 text-[9px] text-foreground/50">
          {estado.rol === "enviar" ? "enviando" : "recibiendo"}
        </Badge>
        {enCurso && (
          <button
            type="button"
            onClick={() => motor.cancelar(estado.id)}
            title="Cancelar"
            className="shrink-0 cursor-pointer text-foreground/40 hover:text-red-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {enCurso && (
        <>
          <BarraProgreso progreso={estado.progreso} trozos={estado.trozos} />
          <div className="flex justify-between text-[9px] text-foreground/45">
            <span>
              {estado.trozos > 0 ? Math.round((estado.progreso / estado.trozos) * 100) : 0}% · {tamanoLegible(estado.tamano)}
            </span>
            <span>{velocidadLegible(estado)}</span>
          </div>
        </>
      )}

      {/* (MPT1108B) Candado, reparto por vías, velocidad total y «Verificado (SHA-256)». */}
      <CifradoViasArchivo cifradoArchivo={estado.cifradoArchivo} repartoVias={estado.repartoVias} velocidadBps={enCurso ? estado.velocidadBps : undefined} verificado={estado.fase === "completada"} />

      {estado.fase === "completada" && (
        <div className="flex flex-wrap items-center gap-1.5 text-[9px]">
          <Badge variant="outline" className="gap-1 border-emerald-400/40 text-emerald-300">
            <CheckCircle2 className="h-3 w-3" /> completada · {tamanoLegible(estado.tamano)}
          </Badge>
          {estado.rol === "recibir" && blob && (
            <>
              <button
                type="button"
                onClick={abrir}
                className="cursor-pointer rounded-full border border-foreground/15 px-2 py-0.5 text-foreground/65 hover:border-sky-400/40"
              >
                Abrir
              </button>
              <button
                type="button"
                onClick={guardar}
                className="flex items-center gap-1 cursor-pointer rounded-full border border-foreground/15 px-2 py-0.5 text-foreground/65 hover:border-sky-400/40"
              >
                <Download className="h-3 w-3" /> Guardar
              </button>
              <button
                type="button"
                onClick={() => void anadirABiblioteca()}
                disabled={ocupado}
                className="flex items-center gap-1 cursor-pointer rounded-full border border-foreground/15 px-2 py-0.5 text-foreground/65 hover:border-sky-400/40 disabled:cursor-wait disabled:opacity-50"
              >
                <FolderPlus className="h-3 w-3" /> Añadir a la Biblioteca
              </button>
            </>
          )}
        </div>
      )}

      {conError && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[9px]">
          <Badge variant="outline" className="gap-1 border-red-400/40 text-red-300" title={estado.motivo}>
            <XCircle className="h-3 w-3" /> {estado.fase === "rechazada" ? "rechazada" : "error"}
            {estado.motivo ? ` · ${estado.motivo}` : ""}
          </Badge>
          {puedeReintentar && (
            <button
              type="button"
              onClick={reintentar}
              className="flex items-center gap-1 cursor-pointer rounded-full border border-foreground/15 px-2 py-0.5 text-foreground/65 hover:border-sky-400/40"
            >
              <RotateCw className="h-3 w-3" /> Reintentar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Lista completa de transferencias (activas + terminadas), para incrustar en el panel de la malla. */
export function TransferenciasArchivoLista() {
  const transferencias = useTransferenciasArchivo();
  const visibles = transferencias.filter((e) => e.fase !== "pendiente-aceptar");
  if (visibles.length === 0) {
    return (
      <div className="rounded-xl border border-foreground/10 bg-foreground/[0.03] p-2.5 text-[11px] text-foreground/45">
        Sin transferencias de archivo por ahora.
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      {visibles
        .slice()
        .sort((a, b) => b.actualizadoMs - a.actualizadoMs)
        .map((e) => (
          <TransferenciaRow key={e.id} estado={e} />
        ))}
    </div>
  );
}

/* ─────────────────────────── Envíos entrantes (ventana global) ─────────────────────────── */

/**
 * TransferenciasArchivoToast — montado GLOBALMENTE por `MallaNeuronasMount` para que lo que llega se
 * vea aunque el panel esté cerrado. Desde ARC1108A (2026-11-08) ya no es una tarjeta flotante por
 * archivo: los archivos que llegan juntos forman UN envío y se deciden en UNA ventana (carpetas,
 * vistas previas, selección, aceptar/rechazar todos, inspección local y con IA, progreso). Ver
 * `envios-entrantes.tsx`. Política "preguntar": siempre para otras cuentas y apps vinculadas, o
 * misma cuenta si el usuario desactivó el auto-aceptar.
 */
export function TransferenciasArchivoToast() {
  const transferencias = useTransferenciasArchivo();
  return <EnviosEntrantes motor={motorArchivosCompartido()} transferencias={transferencias} />;
}
