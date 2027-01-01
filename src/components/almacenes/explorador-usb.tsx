"use client";

/**
 * ExploradorUsb — las carpetas y archivos de la USB StarSeed Viva desde cualquier neurona (USV1223B).
 *
 * Al tocar un archivo se abre en la ventana nativa «Abrir con StarSeed OS»: visor, guardar en un cerebro,
 * compartir y otras formas. Si la USB o la Mac no están, dice qué se puede abrir todavía y dónde.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, File as IconoArchivo, Folder, HardDrive, Loader2, Lock, RefreshCw, Search } from "lucide-react";
import { SobrasUsbPanel } from "@/components/almacenes/sobras-usb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { almacenDeCerebro, hace, type AlmacenCuenta } from "@/lib/almacenes/almacenes-cuenta";
import { listarCerebros } from "@/lib/brains/brains";
import { bytesLegibles } from "@/lib/nativa/almacenes-cliente";
import { abrirEnVentana, olvidarPuerta, pedirBusqueda, pedirCarpeta, pedirEstado, SinUsb } from "@/lib/usb-viva/cliente";
import { ENLACE_MEDIO, enlaceUsb, madreDe, migasDe, type BusquedaUsb, type CarpetaUsb, type EntradaUsb, type EstadoUsb } from "@/lib/usb-viva/tipos";

const FILA = "flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left text-sm";

function TambienEn({ medios }: { medios: string[] }) {
  if (medios.length === 0) return null;
  return (
    <p className="text-xs text-white/60">
      También en:{" "}
      {medios.map((m, i) => (
        <span key={m}>
          {i > 0 ? ", " : ""}
          {!ENLACE_MEDIO[m] ? m : ENLACE_MEDIO[m].startsWith("/") ? (
            <Link href={ENLACE_MEDIO[m]} className="text-cyan-200 underline underline-offset-2">{m}</Link>
          ) : (
            <a href={ENLACE_MEDIO[m]} target="_blank" rel="noopener noreferrer" className="text-cyan-200 underline underline-offset-2">{m}</a>
          )}
        </span>
      ))}
    </p>
  );
}

/** Sin la Mac: lo último que ella dejó escrito en el cerebro de la cuenta. */
function SinLaMac({ ahora }: { ahora: number }) {
  const [a, setA] = useState<AlmacenCuenta | null>(null);
  useEffect(() => {
    let vivo = true;
    void listarCerebros().then((r) => {
      if (vivo && r.ok) setA(r.brains.map(almacenDeCerebro).find((x) => x?.automatico) ?? null);
    }).catch(() => undefined);
    return () => { vivo = false; };
  }, []);
  if (!a) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm text-white/70">Mientras tanto, esto es lo que guarda y dónde más puedes abrirlo. Última noticia {hace(a.actualizadoMs, ahora)}.</p>
      <ul className="divide-y divide-white/10 rounded-md border border-white/10">
        {a.carpetas.map((c) => (
          <li key={c.ruta} className="space-y-0.5 px-3 py-2.5">
            <p className="text-sm text-violet-50">{c.ruta}</p>
            <p className="text-xs text-white/60">{c.que}</p>
            {c.tambienEn.length > 0 ? <TambienEn medios={c.tambienEn} /> : <p className="text-xs text-white/60">Parte de esto solo está en la USB</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Fila({ e, conRuta, abrible, ocupado, onAbrir }: { e: EntradaUsb; conRuta: boolean; abrible: boolean; ocupado: boolean; onAbrir: (e: EntradaUsb) => void }) {
  const cuerpo = (
    <>
      {e.cerrado ? <Lock className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
        : e.tipo === "carpeta" ? <Folder className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
          : ocupado ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-white/60" aria-hidden="true" />
            : <IconoArchivo className="h-4 w-4 shrink-0 text-white/60" aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="block break-words text-violet-50">{e.nombre}</span>
        {conRuta ? <span className="block truncate text-xs text-white/50">{madreDe(e.ruta)}</span> : null}
        {e.cerrado && e.tipo === "archivo" ? <span className="block text-xs text-amber-200/80">Clave: no se abre desde aquí</span> : null}
      </span>
      {e.tipo === "archivo" ? <span className="shrink-0 text-xs tabular-nums text-white/50">{bytesLegibles(e.bytes)}</span> : <ChevronRight className="h-4 w-4 shrink-0 text-white/40" aria-hidden="true" />}
    </>
  );
  if (e.tipo === "carpeta") return <Link href={enlaceUsb(e.ruta)} className={`${FILA} transition-colors duration-200 hover:bg-white/5`}>{cuerpo}</Link>;
  if (e.cerrado || !abrible) return <div className={FILA}>{cuerpo}</div>;
  return <button type="button" disabled={ocupado} onClick={() => onAbrir(e)} className={`${FILA} cursor-pointer transition-colors duration-200 hover:bg-white/5`}>{cuerpo}</button>;
}

export function ExploradorUsb() {
  const router = useRouter();
  const ruta = useSearchParams().get("ruta") ?? "";
  const [estado, setEstado] = useState<EstadoUsb | null>(null);
  const [carpeta, setCarpeta] = useState<CarpetaUsb | null>(null);
  const [fallo, setFallo] = useState<{ motivo: string; texto: string } | null>(null);
  const [texto, setTexto] = useState("");
  const [hallado, setHallado] = useState<BusquedaUsb | null>(null);
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);

  const contarFallo = useCallback((e: unknown) => setFallo(
    e instanceof SinUsb ? { motivo: e.motivo, texto: e.message } : { motivo: "sin-red", texto: "No se pudo leer la USB. Inténtalo de nuevo." },
  ), []);

  useEffect(() => {
    let vivo = true;
    void pedirEstado().then((x) => vivo && setEstado(x)).catch(() => undefined);
    return () => { vivo = false; };
  }, [vuelta]);

  useEffect(() => {
    let vivo = true;
    setCarpeta(null);
    setFallo(null);
    setHallado(null);
    void pedirCarpeta(ruta).then(async (c) => {
      if (!vivo) return;
      setCarpeta(c);
      // Un enlace directo a un archivo lo abre; sin dejar esta página detrás, o «Atrás» lo volvería a abrir.
      if (c.archivo && !c.archivo.cerrado && c.origen !== "lista") {
        await abrirEnVentana(c.archivo, c);
        if (vivo) router.replace("/abrir-con");
      }
    }).catch((e) => vivo && contarFallo(e));
    return () => { vivo = false; };
  }, [ruta, vuelta, router, contarFallo]);

  const abrir = async (e: EntradaUsb) => {
    setAbriendo(e.ruta);
    try {
      // Desde la búsqueda no se sabe aún de dónde sale: se pregunta por ese archivo.
      const de = hallado || !carpeta ? await pedirCarpeta(e.ruta) : carpeta;
      if (de.origen === "lista") throw new SinUsb("no-existe", "Ese archivo solo está en la USB y ahora no está conectada.");
      await abrirEnVentana(de.archivo ?? e, de);
      router.push("/abrir-con");
    } catch (x) {
      contarFallo(x);
    } finally {
      setAbriendo(null);
    }
  };

  const buscar = async () => {
    if (!texto.trim()) return setHallado(null);
    try {
      setHallado(await pedirBusqueda(texto));
    } catch (e) {
      contarFallo(e);
    }
  };

  const ahora = Date.now();
  const entradas = hallado?.entradas ?? (carpeta?.archivo ? [carpeta.archivo] : carpeta?.entradas) ?? [];
  const otroServidor = estado !== null && !estado.conocida;
  const listaDe = hallado?.listaDe ?? carpeta?.listaDe ?? null;

  return (
    <main className="mx-auto min-h-screen w-full min-w-0 max-w-4xl space-y-5 px-4 pb-32 pt-8">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-violet-50">
          <HardDrive className="h-5 w-5 text-cyan-300" aria-hidden="true" /> USB StarSeed Viva
        </h1>
        {estado?.conocida ? (
          <p className="text-sm text-white/60">
            {estado.conectada ? "Conectada" : `Desconectada, vista por última vez ${hace(estado.ultimaConexionMs, ahora)}`}
            {estado.haciendo ? ` · copiando: ${estado.haciendo}` : ""}
            {estado.volumenes.map((v) => ` · ${v.nombre}: ${v.libreGb} GB libres de ${v.totalGb}`).join("")}
          </p>
        ) : null}
        <Link href="/almacenes" className="text-xs text-cyan-200 underline underline-offset-2">Estado de las copias y opciones</Link>
      </header>

      {ruta === "" && estado?.conocida ? <SobrasUsbPanel /> : null}

      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void buscar(); }}>
        <Input value={texto} onChange={(e) => { setTexto(e.target.value); if (!e.target.value) setHallado(null); }} placeholder="Buscar por nombre en toda la USB" aria-label="Buscar por nombre en toda la USB" />
        <Button type="submit" variant="outline" className="cursor-pointer"><Search className="mr-2 h-4 w-4" aria-hidden="true" />Buscar</Button>
      </form>

      <nav aria-label="Carpeta actual" className="flex flex-wrap items-center gap-1 text-sm text-white/60">
        <Link href={enlaceUsb()} className="hover:text-white">Inicio</Link>
        {migasDe(ruta).map((m) => (
          <span key={m.ruta} className="flex min-w-0 items-center gap-1">
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <Link href={enlaceUsb(m.ruta)} className="break-all hover:text-white">{m.nombre}</Link>
          </span>
        ))}
      </nav>

      {fallo || otroServidor ? (
        <div className="space-y-4">
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100">
            <p className="min-w-0 flex-1 basis-60">{fallo?.texto ?? "Este servidor de MetaGenesis no es la Mac donde se conecta la USB."}</p>
            <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => { olvidarPuerta(); setVuelta((v) => v + 1); }}>
              <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />Reintentar
            </Button>
          </div>
          {otroServidor || fallo?.motivo === "mac-apagada" || fallo?.motivo === "sin-red" ? <SinLaMac ahora={ahora} /> : null}
        </div>
      ) : !carpeta && !hallado ? (
        <p className="flex items-center gap-2 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Abriendo la carpeta</p>
      ) : (
        <section className="space-y-3">
          {!hallado && carpeta?.origen === "mac" ? <p className="text-sm text-amber-100">La USB no está conectada. Estos son los archivos de la Mac de los que sale la copia, y se pueden abrir.</p> : null}
          {!hallado && carpeta?.origen === "lista" ? <p className="text-sm text-amber-100">La USB no está conectada. Puedes ver qué hay{listaDe ? ` (lista de ${hace(listaDe, ahora)})` : ""}, pero para abrirlo hay que conectarla a la Mac.</p> : null}
          {!hallado && carpeta?.que ? <p className="text-sm text-white/70">{carpeta.que}</p> : null}
          {!hallado && carpeta ? <TambienEn medios={carpeta.tambienEn} /> : null}
          {hallado ? <p className="text-sm text-white/70">{hallado.listaDe === null ? "La lista para buscar se crea al terminar la próxima copia." : `${hallado.entradas.length}${hallado.recortada ? " o más" : ""} resultados, de la lista de ${hace(hallado.listaDe, ahora)}.`}</p> : null}
          {entradas.length > 0 ? (
            <ul className="divide-y divide-white/10 rounded-md border border-white/10 bg-black/15">
              {entradas.map((e) => (
                <li key={e.ruta}><Fila e={e} conRuta={hallado !== null} abrible={hallado !== null || carpeta?.origen !== "lista"} ocupado={abriendo === e.ruta} onAbrir={(x) => void abrir(x)} /></li>
              ))}
            </ul>
          ) : !hallado ? <p className="text-sm text-white/60">Esta carpeta está vacía.</p> : null}
          {!hallado && carpeta?.recortada ? <p className="text-xs text-white/60">Hay más archivos de los que caben aquí. Usa la búsqueda para encontrar los demás.</p> : null}
        </section>
      )}
    </main>
  );
}

export default ExploradorUsb;
