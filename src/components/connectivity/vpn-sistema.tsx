"use client";

/**
 * VPN1224A · «VPN de todo el aparato», con sus opciones y sin sacar la malla de su sitio. En este aparato la pone y la enciende
 * la propia app (VPN1224B); para los demás, o en la web, prepara el archivo que entiende la VPN de su sistema, que se enseña una
 * vez y no se guarda. Contrato: `architecture/vpn-y-malla-1223.md`.
 */

import { useEffect, useId, useRef, useState } from "react";
import QRCode from "qrcode";
import { ArrowDown, ArrowUp, ChevronDown, Copy, Download, FileUp, Loader2, RefreshCw, Shield, ShieldAlert, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { crearPerfil, salidaVpn, type ClienteSalida, type SalidaVpn } from "@/lib/network/salida-vpn";
import { sistemaDe, vpnAparato, type EstadoVpnAparato, type VpnAparato } from "@/lib/network/vpn-aparato";
import { ARCHIVO_SISTEMA, NOMBRE_SISTEMA, OPCIONES_SISTEMA, prepararParaSistema, type OpcionesSistema, type SistemaVpn } from "@/lib/network/vpn-sistema";

const CAMPO = "min-w-0 rounded-lg border border-slate-400/30 !bg-black/30 px-2 py-1.5 text-xs text-inherit placeholder:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400";
const BOTON = "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-400/30 bg-slate-400/10 px-2.5 py-1.5 text-xs font-medium transition-colors duration-200 hover:bg-slate-400/20 disabled:cursor-not-allowed disabled:opacity-45";
const FUERTE = "border-sky-400/50 bg-sky-500/20 hover:bg-sky-500/30";
const SISTEMAS = Object.keys(NOMBRE_SISTEMA) as SistemaVpn[];

const TIENDA: Partial<Record<SistemaVpn, string>> = {
  android: "https://play.google.com/store/apps/details?id=com.wireguard.android", iphone: "https://apps.apple.com/app/wireguard/id1441195209",
  mac: "https://apps.apple.com/app/wireguard/id1451685025", windows: "https://www.wireguard.com/install/",
};
const PASOS: Record<SistemaVpn, string[]> = {
  android: ["Instala WireGuard.", "En WireGuard, pulsa +, elige «Escanear desde código QR» o importa el archivo y ponle un nombre.", "Enciéndela. Android pregunta una vez si confías en ella."],
  iphone: ["Instala WireGuard.", "En WireGuard, pulsa +, elige crear desde código QR o desde archivo y ponle un nombre.", "Acepta el permiso para añadir la VPN. Desde entonces también se enciende en Ajustes › VPN."],
  mac: ["Instala WireGuard.", "En WireGuard, importa el archivo y acepta el permiso para añadir la VPN.", "Desde entonces también se enciende en Ajustes del Sistema › VPN."],
  windows: ["Instala WireGuard. Windows pide permiso de administrador.", "En WireGuard, importa el archivo.", "Pulsa «Activar»."],
  linux: ["Guarda el archivo en Descargas.", "Pega la orden de abajo en la terminal: la añade al menú de red del sistema, apagada.", "Enciéndela en el menú de red, como cualquier otra VPN."],
};
const AUTOMATICO: Record<SistemaVpn, string> = {
  android: "Para que esté siempre puesta: Ajustes › Red e internet › VPN › WireGuard › «VPN siempre activada». Si además enciendes «Bloquear conexiones sin VPN», Android deja sin red a todo lo que va por fuera, también a StarSeed OS.",
  iphone: "Para que se encienda sola, edita el túnel en WireGuard y activa «On-Demand»: puedes elegir en qué Wi-Fi sí y en cuáles no.",
  mac: "Para que se encienda sola, edita el túnel en WireGuard y activa «On-Demand»: puedes elegir en qué Wi-Fi sí y en cuáles no.",
  windows: "Si la dejas activada, WireGuard la vuelve a poner al encender el equipo.",
  linux: "Para que se encienda sola: nmcli connection modify starseed connection.autoconnect yes",
};
/** Lo que pide cada sistema la primera vez que la app pone o enciende la VPN. */
const PERMISO: Record<SistemaVpn, string> = {
  android: "Al encenderla, Android pregunta una vez si confías en ella.", iphone: "",
  mac: "macOS pide tu contraseña de administrador al ponerla.", windows: "Windows pide permiso de administrador al ponerla.",
  linux: "Aparece también en el menú de red del sistema.",
};
const ORDEN_LINUX = `nmcli connection import type wireguard file ~/Downloads/${ARCHIVO_SISTEMA} && nmcli connection modify starseed connection.autoconnect no; nmcli connection down starseed 2>/dev/null; true`;

/** Qué pasa con StarSeed OS mientras esa VPN está puesta. Cada sistema deja hacer una cosa distinta. */
function malla(s: SistemaVpn, o: OpcionesSistema): string {
  if (s === "windows" && o.bloqueoTotal) return "Con el bloqueo total, la malla por Wi-Fi y red local se para mientras esté puesta. Bluetooth y LoRa siguen.";
  if (!o.mallaFuera && s !== "linux") return "Las direcciones locales también entran en la VPN: las neuronas de tu casa pueden dejar de verse por Wi-Fi. Bluetooth y LoRa siguen.";
  if (s === "android" && o.appFuera) return "StarSeed OS va entera por fuera: toda la malla sigue como sin VPN. Lo demás del teléfono sale por ella.";
  return "Bluetooth, LoRa, tu Wi-Fi y las neuronas cercanas van por fuera. Lo que StarSeed OS haga por internet, como una llamada a otra ciudad, sale por la VPN: funciona, con algo más de retraso.";
}

function sistemaDeAqui(): SistemaVpn {
  const u = navigator.userAgent;
  // Un iPad se presenta como Mac: lo delata la pantalla táctil.
  return /Android/.test(u) ? "android" : /iPhone|iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? "iphone" : /Mac/.test(u) ? "mac" : /Windows/.test(u) ? "windows" : "linux";
}

function Opcion({ rotulo, detalle, puesta, cambiar }: { rotulo: string; detalle: string; puesta: boolean; cambiar: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2">
      <input type="checkbox" className="mt-0.5 h-4 w-4 cursor-pointer accent-sky-500" checked={puesta} onChange={(e) => cambiar(e.target.checked)} />
      <span><span className="font-medium">{rotulo}</span><span className="block opacity-60">{detalle}</span></span>
    </label>
  );
}

const megas = (b: number | null) => `${((b ?? 0) / 1024 ** 2).toFixed(1)} MB`;

/** La VPN que la app ya puso en este aparato: encenderla, apagarla y quitarla. */
function Puesta({ e, mandar, ajustes, ocupado, error }: { e: EstadoVpnAparato; mandar: (o: "encender" | "apagar" | "quitar" | "automatica" | "actualizar", datos?: Record<string, unknown>) => void; ajustes: () => void; ocupado: boolean; error: string | null }) {
  const activa = e.fase !== "apagada";
  const mal = e.error ?? error;
  const Icono = e.fase === "encendida" ? ShieldCheck : mal ? ShieldAlert : Shield;
  return (
    <section aria-label="VPN de todo el aparato" data-vpn-aparato={e.fase} className={cn("space-y-2.5 rounded-xl border px-3 py-3 text-xs", e.fase === "encendida" ? "border-emerald-400/40 bg-emerald-500/10" : "border-slate-400/25 bg-slate-400/[0.06]")}>
      <div className="flex items-center gap-3">
        <Icono className={cn("h-5 w-5 shrink-0", e.fase === "encendida" ? "text-emerald-300" : mal ? "text-amber-300" : "opacity-60")} aria-hidden />
        <div className="min-w-0 flex-1" role="status">
          {/* VPN0102A · El mismo nombre antes y después de ponerla: sin él, quien la busca no la encuentra. */}
          <p className="opacity-60">VPN de todo el aparato</p>
          <p className="truncate text-sm font-semibold">Por «{e.nombre ?? "tu VPN"}»</p>
          <p className="opacity-70">{{ "sin-poner": "", apagada: "Apagada", conectando: "Conectando…", encendida: "Encendida", error: "No está funcionando" }[e.fase]}</p>
        </div>
        <button type="button" role="switch" aria-checked={activa} aria-label="VPN de todo el aparato" disabled={ocupado} onClick={() => mandar(activa ? "apagar" : "encender")} className={cn("relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-45", activa ? "border-emerald-300/60 bg-emerald-500/60" : "border-slate-400/40 bg-slate-500/30")}>
          <span className={cn("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform duration-200", activa && "translate-x-5")} />
        </button>
      </div>
      {mal && <p role="alert" className="text-amber-300">{mal}</p>}
      {e.vieja && <p className="text-amber-300">Falta ponerla al día: la app trae una versión más nueva de esta VPN. El sistema pide permiso de administrador una vez.</p>}
      {e.fase === "encendida" && e.recibidos !== null && (
        <p className="flex items-center gap-1.5 opacity-70"><ArrowDown className="h-3.5 w-3.5" aria-hidden /> {megas(e.recibidos)} <ArrowUp className="ml-1 h-3.5 w-3.5" aria-hidden /> {megas(e.enviados)}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {e.plataforma === "android"
          ? <button type="button" className={BOTON} onClick={ajustes}>Dejarla siempre encendida</button>
          : <Opcion rotulo="Encenderla sola" detalle="Al arrancar el equipo." puesta={e.automatica} cambiar={(si) => mandar("automatica", { activa: si })} />}
        {e.vieja && <button type="button" className={cn(BOTON, FUERTE)} disabled={ocupado} onClick={() => mandar("actualizar")}><RefreshCw className="h-3.5 w-3.5" aria-hidden /> Ponerla al día</button>}
        <button type="button" className={cn(BOTON, "ml-auto")} disabled={ocupado} onClick={() => mandar("quitar")}><Trash2 className="h-3.5 w-3.5" aria-hidden /> Quitar</button>
      </div>
      {e.plataforma === "android" && <p className="opacity-60">En la pantalla que se abre, toca la rueda de StarSeed OS y activa «VPN siempre activada». Deja sin marcar «Bloquear conexiones sin VPN»: cortaría la malla.</p>}
    </section>
  );
}

const partes = (v: string) => v.split(/[\s,]+/).filter(Boolean);

/** El nombre de un archivo de otro proveedor: su servidor, sin el puerto. */
const servidorDe = (conf: string) => /^Endpoint = (.+):\d+$/m.exec(conf)?.[1] ?? "";

export function VpnSistema({ cliente = salidaVpn, vpn = vpnAparato }: { cliente?: ClienteSalida; vpn?: VpnAparato }) {
  const grupo = useId();
  const caja = useRef<HTMLDetailsElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [sistema, setSistema] = useState<SistemaVpn>("linux");
  const [o, setO] = useState<OpcionesSistema>(OPCIONES_SISTEMA);
  const [nodo, setNodo] = useState<SalidaVpn | null>(null);
  const [texto, setTexto] = useState("");
  const [hecho, setHecho] = useState<{ conf: string; sistema: SistemaVpn; qr: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aqui, setAqui] = useState<EstadoVpnAparato | null>(null);
  const [errorAqui, setErrorAqui] = useState<string | null>(null);
  const puesta = aqui !== null && aqui.disponible && aqui.fase !== "sin-poner";
  const [conectando, suSistema] = [aqui?.fase === "conectando", sistemaDe(aqui)];

  useEffect(() => setSistema(sistemaDeAqui()), []);
  // Quién es este aparato lo sabe mejor la app que el navegador.
  useEffect(() => { if (suSistema) setSistema(suSistema); }, [suSistema]);
  useEffect(() => {
    let vivo = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const mirar = async () => {
      const e = document.hidden ? null : await vpn.ver().catch(() => null);
      if (!vivo) return;
      if (e) setAqui(e);
      if (puesta) reloj = setTimeout(mirar, conectando ? 1500 : 4000);
    };
    void mirar();
    return () => { vivo = false; clearTimeout(reloj); };
  }, [vpn, puesta, conectando]);
  // PIN1224A · La lista de permisos trae hasta aquí («/senales?ver=vpn&aparato=1»): se abre ya desplegado.
  useEffect(() => {
    if (!caja.current || new URLSearchParams(window.location.search).get("aparato") !== "1") return;
    caja.current.open = true;
    caja.current.scrollIntoView?.({ block: "start" });
  }, []);
  useEffect(() => { if (abierto) void cliente.ver().then(setNodo); }, [abierto, cliente]);

  const poner = (x: Partial<OpcionesSistema>) => setO((y) => ({ ...y, ...x }));
  const integrada = aqui?.disponible === true && sistema === suSistema;
  const mandar = async (orden: Parameters<VpnAparato["orden"]>[0], datos?: Record<string, unknown>) => {
    setOcupado(true);
    setErrorAqui(null);
    try { setAqui(await vpn.orden(orden, datos)); } catch (e) { setErrorAqui(e instanceof Error ? e.message : "No se pudo hacer."); } finally { setOcupado(false); }
  };
  const preparar = async (origen: () => Promise<string>, nombre?: string) => {
    setOcupado(true);
    setError(null);
    try {
      const conf = prepararParaSistema(await origen(), sistema, o);
      if (integrada) {
        setAqui(await vpn.orden("guardar", { nombre: nombre ?? servidorDe(conf), conf }));
        setErrorAqui(null);
        setTexto("");
        if (caja.current) caja.current.open = false;
        return true;
      }
      const movil = sistema === "android" || sistema === "iphone";
      setHecho({ conf, sistema, qr: movil ? await QRCode.toString(conf, { type: "svg", margin: 2, errorCorrectionLevel: "L" }).catch(() => null) : null });
      setTexto("");
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo preparar."); return false; } finally { setOcupado(false); }
  };
  // Las opciones se comprueban antes de dar de alta nada en el nodo.
  const desdeNodo = () => {
    let id = "";
    return preparar(async () => {
      prepararParaSistema("[Interface]\nPrivateKey = x\nAddress = 10.0.0.2/32\n[Peer]\nPublicKey = x\nEndpoint = 192.0.2.1:1\nAllowedIPs = 0.0.0.0/0", sistema, o);
      ({ id } = await cliente.orden<{ id: string }>("pedir", { aparato: `${NOMBRE_SISTEMA[sistema]} · todo el aparato` }));
      return (await crearPerfil(cliente, id)).texto;
    }, nodo?.nodo).then((bien) => { if (!bien && id) void cliente.orden("quitar", { id }).catch(() => undefined); });
  };
  const descargar = () => {
    if (!hecho) return;
    const url = URL.createObjectURL(new Blob([hecho.conf], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = ARCHIVO_SISTEMA;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const copiar = (t: string) => void navigator.clipboard?.writeText(t).catch(() => undefined);
  const windows = sistema === "windows";

  return (
    <>
    {puesta && <Puesta e={aqui} mandar={(x, d) => void mandar(x, d)} ajustes={() => void vpn.ajustesDelSistema()} ocupado={ocupado} error={errorAqui} />}
    <details ref={caja} className="group rounded-xl border border-slate-400/25 bg-slate-400/[0.06] text-xs" onToggle={(e) => setAbierto(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <Smartphone className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
        <span className="min-w-0 flex-1">{puesta ? "Cambiar el servidor o preparar otro aparato" : "VPN de todo el aparato"}<span className="block text-xs font-normal opacity-60">Para todos los programas, no solo StarSeed OS</span></span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60 transition-transform duration-200 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 border-t border-slate-400/20 px-3 py-3">
        {!hecho ? (
          <>
            <fieldset>
              <legend className="mb-1.5 font-medium">Para qué aparato</legend>
              <div className="flex flex-wrap gap-1.5">
                {SISTEMAS.map((s) => (
                  <label key={s} className={cn(BOTON, "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sky-400", s === sistema && FUERTE)}>
                    <input type="radio" name={grupo} className="sr-only" checked={s === sistema} onChange={() => setSistema(s)} />{NOMBRE_SISTEMA[s]}{aqui?.disponible && s === suSistema && " · este aparato"}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="space-y-2">
              {sistema !== "linux" && <Opcion rotulo="La malla y mi red local, por fuera" detalle="Neuronas cercanas, Wi-Fi directo, impresoras y pantallas de casa." puesta={o.mallaFuera && !(windows && o.bloqueoTotal)} cambiar={(mallaFuera) => poner({ mallaFuera, ...(mallaFuera ? { bloqueoTotal: false } : {}) })} />}
              {sistema === "android" && <Opcion rotulo="StarSeed OS entera, por fuera" detalle={integrada ? "También lo que hace por internet." : "También lo que hace por internet. Quítalo si ese Android no tiene la app instalada: WireGuard no arrancaría."} puesta={o.appFuera} cambiar={(appFuera) => poner({ appFuera })} />}
              <Opcion rotulo="Que el IPv6 no se escape" detalle="Si el servidor no lo da, se corta en vez de salir directo con tu dirección." puesta={o.cerrarIpv6} cambiar={(cerrarIpv6) => poner({ cerrarIpv6 })} />
              {windows && <Opcion rotulo="Bloqueo total" detalle="Windows corta todo lo que no vaya por la VPN, también tu red local." puesta={o.bloqueoTotal} cambiar={(bloqueoTotal) => poner({ bloqueoTotal })} />}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1"><span className="font-medium">Otras direcciones por fuera</span>
                <input className={cn(CAMPO, "w-full")} placeholder="203.0.113.0/24" defaultValue={o.fuera.join(", ")} onChange={(e) => poner({ fuera: partes(e.target.value) })} /></label>
              <label className="space-y-1"><span className="font-medium">DNS</span>
                <input className={cn(CAMPO, "w-full")} placeholder="Los del servidor" defaultValue={o.dns.join(", ")} onChange={(e) => poner({ dns: partes(e.target.value) })} /></label>
            </div>
            <p role="note" className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-2">{malla(sistema, o)}</p>
            {integrada ? <p className="opacity-70">La pone StarSeed OS, sin instalar nada más. {PERMISO[sistema]}</p>
              : sistema === "iphone" ? <p className="opacity-70">Apple no deja que StarSeed OS la ponga todavía: en iPhone y iPad hace falta la app libre WireGuard.</p>
              : <p className="opacity-70">{(sistema === suSistema && aqui?.motivo) || "Si ese aparato tiene la app de StarSeed OS al día, ponla desde ella: no hace falta instalar nada más. Esto es para los que no la tienen."}</p>}
            {error && <p role="alert" className="text-rose-300">{error}</p>}
            {nodo?.dueno && (
              <button type="button" className={cn(BOTON, FUERTE)} disabled={ocupado} onClick={() => void desdeNodo()}>
                {ocupado && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} {integrada ? "Ponerla" : "Prepararla"} con {nodo.nodo}
              </button>
            )}
            <div className="space-y-2">
              <p className="font-medium">{nodo?.dueno ? "O con el archivo de otro proveedor" : "Con tu archivo de WireGuard"}</p>
              <textarea aria-label="Archivo de WireGuard para todo el aparato" className={cn(CAMPO, "h-20 w-full font-mono")} spellCheck={false} autoComplete="off" placeholder="[Interface] …" value={texto} onChange={(e) => setTexto(e.target.value)} />
              <div className="flex flex-wrap gap-2">
                <label className={BOTON}><FileUp className="h-3.5 w-3.5" aria-hidden /> Abrir archivo
                  <input type="file" accept=".conf,text/plain" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f && f.size < 64 * 1024) void f.text().then(setTexto); }} />
                </label>
                <button type="button" className={BOTON} disabled={ocupado || !texto.trim()} onClick={() => void preparar(async () => texto)}>{integrada ? "Ponerla" : "Preparar"}</button>
              </div>
              <p className="opacity-60">Un archivo vale para un aparato a la vez: no uses aquí uno que ya esté puesto en otro sitio.</p>
            </div>
          </>
        ) : (
          <>
            <p role="status" className="text-amber-300">Lista para {NOMBRE_SISTEMA[hecho.sistema]}. Lleva una clave: no la compartas. No se vuelve a mostrar; cuando la hayas añadido, borra el archivo.</p>
            <ol className="list-decimal space-y-1 pl-4">
              {PASOS[hecho.sistema].map((p, i) => <li key={p}>{p}{i === 0 && TIENDA[hecho.sistema] && <> <a className="underline" href={TIENDA[hecho.sistema]} target="_blank" rel="noopener noreferrer">Abrir la página oficial</a></>}</li>)}
            </ol>
            {hecho.qr && <div role="img" aria-label="Código QR para añadir la VPN" className="mx-auto w-[22rem] max-w-full rounded-xl bg-white [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: hecho.qr }} />}
            {hecho.sistema === "linux" && (
              <div className="flex flex-wrap gap-2">
                <input aria-label="Orden para la terminal" readOnly className={cn(CAMPO, "flex-1 font-mono")} value={ORDEN_LINUX} onFocus={(e) => e.target.select()} />
                <button type="button" className={BOTON} onClick={() => copiar(ORDEN_LINUX)}><Copy className="h-3.5 w-3.5" aria-hidden /> Copiar la orden</button>
              </div>
            )}
            <p className="opacity-70">{AUTOMATICO[hecho.sistema]}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={cn(BOTON, FUERTE)} onClick={descargar}><Download className="h-3.5 w-3.5" aria-hidden /> Guardar el archivo</button>
              <button type="button" className={BOTON} onClick={() => copiar(hecho.conf)}><Copy className="h-3.5 w-3.5" aria-hidden /> Copiar el texto</button>
              <button type="button" className={BOTON} onClick={() => setHecho(null)}>Ya la añadí</button>
            </div>
          </>
        )}
      </div>
    </details>
    </>
  );
}
