"use client";

/** SobrasUsbPanel — la revisión mensual de la USB: qué sobra y qué se borra (USV0101A). Nada se borra sin pulsarlo aquí. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { hace } from "@/lib/almacenes/almacenes-cuenta";
import { bytesLegibles } from "@/lib/nativa/almacenes-cliente";
import { decidirSobras, pedirSobras, SinUsb } from "@/lib/usb-viva/cliente";
import { enlaceUsb, migasDe, type DecisionSobras, type GrupoSobras, type SobrasUsb } from "@/lib/usb-viva/tipos";

const archivos = (n: number): string => `${n.toLocaleString("es")} ${n === 1 ? "archivo" : "archivos"}`;

function Grupo({ g, ocupado, onDecidir }: { g: GrupoSobras; ocupado: boolean; onDecidir: (d: DecisionSobras) => void }) {
  const [seguro, setSeguro] = useState(false);
  return (
    <li className="space-y-2 px-3 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Link href={enlaceUsb(g.carpeta)} className="min-w-0 break-words text-sm text-violet-50 underline-offset-2 hover:underline">{migasDe(g.carpeta).slice(1).map((m) => m.nombre).join(" › ")}</Link>
        <span className="text-xs tabular-nums text-white/60">{bytesLegibles(g.bytes)}, {archivos(g.n)}</span>
      </div>
      <p className="text-xs text-white/60">{g.motivo}.</p>
      <p className={`text-xs ${g.otraCopia ? "text-emerald-200" : "text-amber-200"}`}>
        {g.otraCopia ? "Hay otra copia idéntica en la USB." : "No hay otra copia en la USB. Si tampoco está en otro sitio, borrarlo lo pierde para siempre."}
      </p>
      <details className="text-xs text-white/60">
        <summary className="cursor-pointer">Ver los archivos</summary>
        <ul className="mt-1 max-h-60 space-y-0.5 overflow-y-auto">
          {g.archivos.map((a) => (
            <li key={a.ruta} className="flex justify-between gap-3">
              <Link href={enlaceUsb(a.ruta)} className="min-w-0 break-all hover:text-white">{a.ruta.slice(g.carpeta.length + 1)}</Link>
              <span className="shrink-0 tabular-nums">{bytesLegibles(a.bytes)}</span>
            </li>
          ))}
        </ul>
        {g.n > g.archivos.length ? <p className="mt-1">Y {archivos(g.n - g.archivos.length)} más pequeños.</p> : null}
      </details>
      {g.decision === "borrar" ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-amber-100">
          <span>Se borrará en la próxima copia, en media hora como mucho si la USB está conectada.</span>
          <Button size="sm" variant="outline" className="cursor-pointer" disabled={ocupado} onClick={() => onDecidir("nada")}>No borrar</Button>
        </div>
      ) : seguro ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-amber-100">
          <span>¿Borrar {archivos(g.n)} de la USB?</span>
          <Button size="sm" variant="destructive" className="cursor-pointer" disabled={ocupado} onClick={() => { setSeguro(false); onDecidir("borrar"); }}>Sí, borrar</Button>
          <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => setSeguro(false)}>Cancelar</Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="cursor-pointer" disabled={ocupado} onClick={() => setSeguro(true)}>Borrar</Button>
          <Button size="sm" variant="outline" className="cursor-pointer" disabled={ocupado} onClick={() => onDecidir("conservar")}>Conservar</Button>
        </div>
      )}
    </li>
  );
}

export function SobrasUsbPanel() {
  const [s, setS] = useState<SobrasUsb | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState("");

  useEffect(() => {
    let vivo = true;
    void pedirSobras().then((x) => vivo && setS(x)).catch(() => undefined);
    return () => { vivo = false; };
  }, []);

  const decidir = async (id: string, d: DecisionSobras) => {
    setOcupado(true);
    setFallo("");
    try {
      setS(await decidirSobras(id, d));
    } catch (e) {
      setFallo(e instanceof SinUsb ? e.message : "No se pudo guardar. Inténtalo de nuevo.");
      void pedirSobras().then(setS).catch(() => undefined);
    } finally {
      setOcupado(false);
    }
  };

  if (!s || s.revisadaMs === null) return null;
  const ahora = Date.now();
  const conservados = s.grupos.filter((g) => g.decision === "conservar");
  const grupos = s.grupos.filter((g) => g.decision !== "conservar");
  return (
    <section aria-labelledby="titulo-sobras" className="space-y-2">
      <h2 id="titulo-sobras" className="text-base font-semibold text-violet-50">Lo que podría sobrar</h2>
      <p className="text-sm text-white/60">
        {grupos.length > 0
          ? `${bytesLegibles(grupos.reduce((t, g) => t + g.bytes, 0))} en total. Solo se borra lo que elijas.`
          : "No hay nada por decidir."}{" "}
        Última revisión {hace(s.revisadaMs, ahora)}; se repite cada mes.
      </p>
      {s.borrado ? <p className="text-sm text-white/60">Último borrado {hace(s.borrado.t, ahora)}: {archivos(s.borrado.n)}, {bytesLegibles(s.borrado.bytes)}.{s.borrado.quedan > 0 ? ` ${archivos(s.borrado.quedan)} se quedaron porque habían cambiado o ya no sobraban.` : ""}</p> : null}
      {s.sinMirar.length > 0 ? <p className="text-xs text-white/60">Sin comprobar esta vez, así que no se propone nada suyo: {s.sinMirar.join(", ")}.</p> : null}
      {fallo ? <p role="alert" className="text-sm text-amber-100">{fallo}</p> : null}
      {grupos.length > 0 ? (
        <ul className="divide-y divide-white/10 rounded-md border border-white/10 bg-black/15">
          {grupos.map((g) => <Grupo key={g.id} g={g} ocupado={ocupado} onDecidir={(d) => void decidir(g.id, d)} />)}
        </ul>
      ) : null}
      {conservados.length > 0 ? (
        <details className="text-xs text-white/60">
          <summary className="cursor-pointer">Lo que decidiste conservar ({conservados.length})</summary>
          <ul className="mt-1 space-y-1">
            {conservados.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-words">{g.carpeta.slice(g.carpeta.indexOf("/") + 1)}, {bytesLegibles(g.bytes)}</span>
                <Button size="sm" variant="ghost" className="cursor-pointer" disabled={ocupado} onClick={() => void decidir(g.id, "nada")}>Volver a decidir</Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
