"use client";

/**
 * AlmacenesCuenta — los medios externos reales de la cuenta, cada uno como un cerebro (USV1223A).
 *
 * Lee los cerebros con `config.almacen` y, en la app nativa, los medios conectados a este aparato.
 * Pausar y «Copiar ahora» se guardan en el cerebro: los cumple la neurona que tiene el medio.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Brain as BrainIcon, CheckCircle2, Clock, Folder, FolderOpen, HardDrive, Loader2, Pause, Play, Plus, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  almacenDeCerebro,
  cerebroParaMedio,
  conexionDe,
  hace,
  mediosSinCerebro,
  type AlmacenCuenta,
  type CarpetaAlmacenCuenta,
  type Conexion,
  type PreferenciasAlmacen,
} from "@/lib/almacenes/almacenes-cuenta";
import { getBrain, listarCerebros, saveBrain } from "@/lib/brains/brains";
import { bytesLegibles, candidatosParaCerebro, listarAlmacenesNativos } from "@/lib/nativa/almacenes-cliente";
import { esAppNativa, puenteNativo } from "@/lib/nativa/puente";
import type { Almacen as AlmacenNativo } from "@/lib/nativa/tipos";
import { enlaceUsb } from "@/lib/usb-viva/tipos";
import { cn } from "@/lib/utils";

const REFRESCO_MS = 60_000;

const CONEXION: Record<Conexion, { texto: string; tono: string }> = {
  conectada: { texto: "Conectada", tono: "border-emerald-500/40 text-emerald-300" },
  desconectada: { texto: "Desconectada", tono: "border-white/20 text-white/60" },
  "sin-noticias": { texto: "Sin noticias recientes", tono: "border-amber-500/40 text-amber-300" },
};

function EstadoCarpeta({ carpeta, ahora }: { carpeta: CarpetaAlmacenCuenta; ahora: number }) {
  if (carpeta.estado === "archivo") return <span className="text-white/55">Archivo guardado</span>;
  if (carpeta.estado === "fallo") {
    return (
      <span className="flex items-center gap-1 text-amber-300">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        La última copia falló
      </span>
    );
  }
  if (carpeta.estado === "al-dia") {
    return (
      <span className="flex items-center gap-1 text-emerald-300">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Copiada {hace(carpeta.ultimaCopiaMs, ahora)}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 text-white/55">
      <Clock className="h-3 w-3" aria-hidden="true" />
      Pendiente de copiar
    </span>
  );
}

function TarjetaCuenta({ almacen, conexion, ahora, ocupado, onPreferencias }: {
  almacen: AlmacenCuenta;
  conexion: Conexion;
  ahora: number;
  ocupado: boolean;
  onPreferencias: (cambio: Partial<PreferenciasAlmacen>) => void;
}) {
  const { pausado, pedirAhoraMs } = almacen.preferencias;
  const usado = almacen.totalBytes > 0 ? Math.round(((almacen.totalBytes - almacen.libreBytes) / almacen.totalBytes) * 100) : 0;
  const pedido = pedirAhoraMs > almacen.actualizadoMs;
  return (
    <Card className="border-white/10 bg-white/[0.03] backdrop-blur-sm" data-testid="almacen-cuenta">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex items-center gap-2 text-base text-violet-50">
              <HardDrive className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
              <span className="truncate">{almacen.nombre}</span>
            </CardTitle>
            <CardDescription className="flex items-center gap-1.5 text-white/55">
              <BrainIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
              Cerebro de tu cuenta{almacen.neurona ? ` · se conecta a ${almacen.neurona}` : ""}
            </CardDescription>
          </div>
          <Badge variant="outline" className={cn("text-[11px]", CONEXION[conexion].tono)}>{CONEXION[conexion].texto}</Badge>
        </div>
        <div className="space-y-2">
          <Progress value={usado} className="h-2 bg-white/10" aria-label={`${usado}% ocupado`} />
          <p className="text-[11px] text-white/60">
            {bytesLegibles(almacen.libreBytes)} libres de {bytesLegibles(almacen.totalBytes)} · conectada por última vez {hace(almacen.ultimaConexionMs, ahora)}
          </p>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {almacen.carpetas.length > 0 ? (
          <ul className="space-y-2">
            {almacen.carpetas.map((c) => (
              <li key={c.ruta} className="space-y-1 rounded-md border border-white/10 bg-black/15 p-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
                  <span className="flex min-w-0 items-center gap-2 text-sm text-violet-50">
                    <Folder className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
                    {almacen.automatico ? (
                      <Link href={enlaceUsb(`viva/${c.ruta}`)} className="truncate underline-offset-4 hover:underline">{c.ruta}</Link>
                    ) : <span className="truncate">{c.ruta}</span>}
                  </span>
                  <EstadoCarpeta carpeta={c} ahora={ahora} />
                </div>
                <p className="text-xs text-white/60">{c.que}</p>
                <p className="text-[11px] text-white/50">{c.tambienEn.length > 0 ? `También en: ${c.tambienEn.join(", ")}` : "Parte de esto solo está aquí"}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-white/55">Vinculada a tu cuenta. Todavía no tiene copias automáticas.</p>
        )}
        {almacen.automatico ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" className="cursor-pointer">
                <Link href={enlaceUsb()}>
                  <FolderOpen className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                  Ver los archivos
                </Link>
              </Button>
              <Button size="sm" variant="outline" className="cursor-pointer" disabled={ocupado || pausado || pedido} onClick={() => onPreferencias({ pedirAhoraMs: Date.now() })}>
                <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                {pedido ? "Copia pedida" : "Copiar ahora"}
              </Button>
              <Button size="sm" variant="outline" className="cursor-pointer" disabled={ocupado} onClick={() => onPreferencias({ pausado: !pausado })}>
                {pausado ? <Play className="mr-2 h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="mr-2 h-3.5 w-3.5" aria-hidden="true" />}
                {pausado ? "Reanudar copias" : "Pausar copias"}
              </Button>
            </div>
            <p className="text-[11px] text-white/50">
              {pausado ? "Las copias automáticas están en pausa." : "Se copia sola al conectarla y cada media hora."} Lo que elijas aquí se aplica en menos de 30 minutos, con la memoria conectada.
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function AlmacenesCuenta() {
  const [almacenes, setAlmacenes] = useState<AlmacenCuenta[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [medios, setMedios] = useState<AlmacenNativo[]>([]);
  const [ahora, setAhora] = useState(() => Date.now());
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const leer = useCallback(async () => {
    const [cuenta, nativos] = await Promise.all([
      listarCerebros(),
      esAppNativa() ? listarAlmacenesNativos(puenteNativo().llamar) : Promise.resolve(null),
    ]);
    setAhora(Date.now());
    setFallo(!cuenta.ok);
    if (cuenta.ok) setAlmacenes(cuenta.brains.map(almacenDeCerebro).filter((a): a is AlmacenCuenta => a !== null));
    if (nativos?.ok) setMedios(candidatosParaCerebro(nativos.valor));
  }, []);

  useEffect(() => {
    void leer();
    const id = window.setInterval(() => {
      if (!document.hidden) void leer();
    }, REFRESCO_MS);
    return () => window.clearInterval(id);
  }, [leer]);

  const aqui = useMemo(() => new Set(medios.map((m) => (m.uuid.trim() || m.serie.trim()).toUpperCase())), [medios]);
  const nuevos = useMemo(() => (almacenes ? mediosSinCerebro(medios, almacenes) : []), [medios, almacenes]);

  const guardar = async (clave: string, accion: () => Promise<unknown>) => {
    setOcupado(clave);
    setAviso(null);
    const guardado = await accion();
    if (!guardado) setAviso("No se pudo guardar el cambio. Revisa la conexión e inténtalo de nuevo.");
    await leer();
    setOcupado(null);
  };

  const cambiar = (a: AlmacenCuenta, cambio: Partial<PreferenciasAlmacen>) =>
    guardar(a.cerebroId, async () => {
      // Se relee: la neurona pudo escribir la ficha mientras tanto.
      const cerebro = await getBrain(a.cerebroId);
      return cerebro && saveBrain({ ...cerebro, config: { ...cerebro.config, almacenPreferencias: { ...a.preferencias, ...cambio } } });
    });

  return (
    <section className="space-y-4" aria-label="Memorias externas de tu cuenta">
      <div>
        <h2 className="text-xl font-bold text-violet-50">Memorias externas</h2>
        <p className="mt-1 text-sm text-white/50">Cada USB o disco vinculado es un cerebro de tu cuenta: aquí ves qué guarda, si está al día y en qué otros sitios está.</p>
      </div>
      {aviso ? <p role="alert" className="text-sm text-amber-300">{aviso}</p> : null}
      {almacenes === null && !fallo ? (
        <p className="flex items-center gap-2 text-sm text-white/60">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Buscando tus memorias
        </p>
      ) : null}
      {fallo ? <p className="text-sm text-white/60">No se pudieron leer los cerebros de tu cuenta. Inicia sesión o revisa la conexión.</p> : null}
      {almacenes?.length === 0 && nuevos.length === 0 && !fallo ? (
        <p className="rounded-md border border-white/10 bg-black/15 p-4 text-sm text-white/60">
          Todavía no hay memorias externas en tu cuenta. {esAppNativa() ? "Conecta una USB o un disco para verla aquí." : "Abre la app de StarSeed OS en el equipo donde conectes la USB para vincularla."}
        </p>
      ) : null}
      {(almacenes ?? []).map((a) => (
        <TarjetaCuenta key={a.cerebroId} almacen={a} conexion={conexionDe(a, ahora, aqui)} ahora={ahora} ocupado={ocupado === a.cerebroId} onPreferencias={(c) => void cambiar(a, c)} />
      ))}
      {nuevos.map((m) => {
        const id = m.uuid || m.serie;
        return (
          <div key={id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-white/20 p-4">
            <div className="min-w-0">
              <p className="truncate text-sm text-violet-50">{m.etiqueta.trim() || "Memoria sin nombre"}</p>
              <p className="text-xs text-white/55">Conectada a este equipo · {bytesLegibles(m.libre_bytes)} libres de {bytesLegibles(m.total_bytes)}</p>
            </div>
            <Button size="sm" className="cursor-pointer" disabled={ocupado !== null} onClick={() => void guardar(id, () => saveBrain(cerebroParaMedio(m, "este equipo", Date.now())))}>
              <Plus className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
              Usar como cerebro
            </Button>
          </div>
        );
      })}
    </section>
  );
}

export default AlmacenesCuenta;
