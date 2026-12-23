"use client";

/**
 * SignalsCenter — PÁGINA "SEÑALES" del hub de conexiones (Adenda 99b).
 * ============================================================================
 * Un único lugar para VER y CONFIGURAR todas las antenas de emisión/recepción
 * de la neurona, autodetectadas en tiempo real, más el RADAR de señales (nodos
 * reales de la malla por RF). Desde aquí se accede a la Red Mesh y a las
 * configuraciones de cada tipo de conexión.
 *
 * Honestidad radical: cada antena muestra su estado REAL y si el OS la controla
 * de verdad o es solo informativa (Wi-Fi/celular/telefonía). SSR-safe.
 */

import { fuenteGeolocalizacion, motivoParaAviso } from "@/lib/senales/geo/fuente-posicion";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  RadioTower, Wifi, Signal, Bluetooth, MapPin, Nfc, Usb, Phone, Volume2,
  ExternalLink, Antenna, Smartphone, Download, Router, Shield, UserCog, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { LimiteDeFallo } from "@/components/sistema/limite-de-fallo"; // SEN1128
import { usePrompt } from "@/components/ui/confirm-dialog";
import { PestanaMapa } from "./mapa-senales/geo/pestana-mapa"; // MAP1114B
import { Map as MapIcon } from "lucide-react"; // MAP1114B
import { PanelVpn } from "@/components/connectivity/panel-vpn"; // VPN1223B
import { MapaSenales } from "./mapa-senales/mapa-senales";
import { DetectedSignalsPanel } from "./detected-signals-panel";
import { PanelInferencia } from "./panel-inferencia";
import { RedMeshCenter } from "./red-mesh-center";
import { ActividadRedRecibida } from "./actividad-red-recibida";
// Adenda 138 · Router / red por neurona (OpenWISP/NetJSON) como pestaña de Señales.
import { RouterCenter } from "@/components/network/router-center";
import { ConnectivityConfigPanel } from "@/components/connectivity/connectivity-config-panel";
// Adenda 149 · ventana «Configuración/actualización de sistemas de Astraura en
// esta neurona» → pestaña «Señales por personalidad».
import { openAstrauraConfig } from "@/lib/astraura/config-ui";
// Adenda 149 · contador VIVO de reglas de antena por personalidad (store
// neurona × personalidad; lectura pura de localStorage, sin red).
import {
  ALL_PERSONAS, getRawOverrides, personaChips, subscribeNeuronPersona,
} from "@/lib/astraura/neuron-persona-systems";
import { thisDeviceId } from "@/lib/neurons/neurons";
import {
  useMeshState, detectSignals, connectMesh, connectWifiNode, getConnectivitySettings,
  subscribeConnectivity, setNeuronPosition, detectPlatform, recommendNative, hasAccountSession,
  startMeshSubsystem,
  type SignalSource, type SignalKind, type NativeRecommendation,
} from "@/ai/astraura/mesh";
import { tauriGlobal } from "@/lib/nativa/info-neurona";
import {
  TRANSPORTES_BWP,
  estadoTransporte,
  transportesOrdenados,
  type TransporteBwp,
  type VinculoBwp,
} from "@/ai/astraura/mesh/transporte-bwp";
// RN5 · Voz de borde (supertonic / 1.58 local) en la misma página Señales:
// indicador con soporte real de hardware y prueba de síntesis corta.
import { detectarCapacidades } from "@/lib/aurora/voz-starseed/capacidades";
import {
  soporteSupertonic,
  nivelParaVoz,
  type SoporteSupertonic,
  type NivelVozSuptonica,
} from "@/lib/aurora/voz-starseed/motor";
// La puerta única (Ola 1015V): Señales no habla por su cuenta, entra por `hablar()`.
import { hablar } from "@/lib/aurora/voz-unica";

// ── Retícula SiO₂ (Ola 1012W): el motor único vive en `motor-cristal-mount` ──
import { VeredictoSeguridad } from "@/components/nfc/veredicto-seguridad";
import { OfertaNodoDisplay } from "@/components/nfc/oferta-nodo-display";
import { describirCapacidad, qrATarjeta } from "@/lib/nfc/respaldo";
import { SeccionCercania } from "@/components/nfc/hoja-cerca";
import { AjustesOfertas, RegistroYVinculos } from "@/components/nfc/cercania-puertas";
import type { TarjetaNeurona } from "@/lib/nfc/tarjeta";
import type { ConfigNodo } from "@/lib/nfc/nodo-oferta";
import type { OfertaNodo, TipoOferta } from "@/lib/nfc/nodo-oferta";
import { evaluarRecibido, type ResultadoEscaneo } from "@/lib/security/vinculos-escaner";
import { PanelReticula } from "@/components/malla/panel-reticula";
import { PanelMapaViasVivo } from "@/components/malla/panel-mapa-vias";
import { MotorCristalMount, useMotorCristal } from "@/components/malla/motor-cristal-mount";
// Permisos de antenas (contrato de la malla de sílice §7): un solo flujo de
// permisos, con su explicación, lo concedido recordado y lo que falta, siempre
// visibles junto a la retícula. Ningún sistema se concede permisos a sí mismo.
import PermisosAntenas from "@/components/malla/permisos-antenas";

const ICON: Record<SignalKind, LucideIcon> = {
  mesh: RadioTower, wifi: Wifi, cellular: Signal, bluetooth: Bluetooth,
  gps: MapPin, nfc: Nfc, serial: Usb, telephony: Phone,
};

const STATUS_META: Record<SignalSource["status"], { label: string; cls: string; dot: string }> = {
  active: { label: "activa", cls: "text-emerald-300 bg-emerald-500/15", dot: "bg-emerald-400" },
  available: { label: "lista", cls: "text-sky-300 bg-sky-500/15", dot: "bg-sky-400" },
  off: { label: "apagada", cls: "text-amber-300 bg-amber-500/15", dot: "bg-amber-400" },
  unsupported: { label: "sin API", cls: "text-white/40 bg-white/[0.05]", dot: "bg-zinc-500" },
  info: { label: "informativa", cls: "text-violet-300 bg-violet-500/15", dot: "bg-violet-400" },
};

/** Resumen legible del cuerpo de un mensaje recibido de la red. */
/** Etiqueta visible del nivel de voz de borde activo en esta neurona. */
const ETIQUETA_NIVEL_VOZ: Record<NivelVozSuptonica, string> = {
  suptonica: "Voz suptónica",
  "158-local": "Voz 1.58 local",
  nube: "Voz en nube",
  tronal: "Voz tronal",
};

export interface SignalsCenterProps {
  embedded?: boolean;
  compact?: boolean;
}

export function SignalsCenter({ embedded = false, compact = false }: SignalsCenterProps) {
  const prompt = usePrompt();
  const mesh = useMeshState();
  const [signals, setSignals] = useState<SignalSource[]>([]);
  const [busy, setBusy] = useState<SignalKind | null>(null);
  const [webMeshOn, setWebMeshOn] = useState(false);
  // NFC1126P: lo que llega por una etiqueta NFC se evalúa antes de abrirse.
  const [recibidoNfc, setRecibidoNfc] = useState<{ resultado: ResultadoEscaneo; url?: string } | null>(null);
  // NFC1126G: sin Web NFC se ofrece el respaldo universal (BLE muy cerca o QR con la misma tarjeta).
  const [respaldoNfc, setRespaldoNfc] = useState<{ vias: string; qr: string; leida?: string } | null>(null);
  const [tarjetaCerca, setTarjetaCerca] = useState<TarjetaNeurona | null>(null);
  // Nodo NFC cuya oferta se está mostrando (al pulsar «Abrir la oferta del nodo»).
  const [ofertaNodoAbierta, setOfertaNodoAbierta] = useState<ConfigNodo | null>(null);
  // Tarjeta propia mínima: solo aporta el id y los transportes comunes para decidir qué se puede ofrecer.
  const propiaCerca = useMemo<TarjetaNeurona>(() => ({
    version: 1, neuronaId: thisDeviceId(), clavePublica: "", cuenta: { modo: "nada" }, claveEfimera: "",
    nonce: "", emitidaEn: 0, ofertas: [], firma: "", transportes: tarjetaCerca?.transportes ?? [],
  }), [tarjetaCerca]);
  const meshRef = useRef(mesh);
  meshRef.current = mesh;
  const montadaRef = useRef(true);
  const relecturaRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    montadaRef.current = true;
    return () => {
      montadaRef.current = false;
      if (relecturaRef.current) {
        clearTimeout(relecturaRef.current);
        relecturaRef.current = null;
      }
    };
  }, []);

  // Señales unifica TODO en pestañas (Adenda 101): «Antenas y señales» + «Red
  // Mesh» (la página Red Mesh integrada como pestaña, sin duplicar ajustes).
  const [tab, setTab] = useState<"antenas" | "redmesh" | "router" | "vpn" | "mapa">("antenas"); // MAP1114B: + "mapa"

  // VPN1223B · «/senales?ver=vpn» abre directamente esa pestaña (enlaces desde Seguridad, Navegador y el tablero).
  useEffect(() => {
    if (!embedded && new URLSearchParams(window.location.search).get("ver") === "vpn") setTab("vpn");
  }, [embedded]);

  // Arranca la malla en cualquier superficie donde aparezca Señales (página,
  // barra superior, Centro de Control) — antes lo hacía la pestaña «Internet».
  useEffect(() => { startMeshSubsystem(); }, []);

  useEffect(() => {
    let alive = true;
    void hasAccountSession().then((v) => alive && setWebMeshOn(v));
    return () => { alive = false; };
  }, [mesh.status]);

  const onlineCount = useMemo(
    () => mesh.nodes.filter((n) => !n.isSelf && n.presence === "online").length,
    [mesh.nodes],
  );

  // Re-detecta SOLO ante cambios significativos (estado/región/vecinos) o eventos
  // de conectividad — NO en cada tick del store (evitaría re-suscribir y llamar a
  // navigator.serial/permissions en bucle). Un contador de secuencia descarta
  // resultados asíncronos fuera de orden; `alive` evita setState tras desmontar.
  useEffect(() => {
    let alive = true;
    const seq = { n: 0 };
    const run = () => {
      const my = ++seq.n;
      // Si el navegador falla al sondear una antena, se conserva la última lista buena en vez de
      // dejar un rechazo sin capturar (que en desarrollo abre la pantalla de error).
      void Promise.resolve(detectSignals(meshRef.current)).then((r) => {
        if (alive && my === seq.n) setSignals(r);
      }).catch(() => undefined);
    };
    run();
    const off = subscribeConnectivity(run);
    return () => {
      alive = false;
      off();
    };
  }, [mesh.status, mesh.region, onlineCount]);

  const activeCtrl = signals.filter((s) => s.controllable && (s.status === "active" || s.status === "available")).length;

  const vinculosBwp = useMemo<VinculoBwp[]>(() => {
    const vinculos: VinculoBwp[] = [];
    const lista = signals.find((signal) => signal.kind === "wifi");
    const downlink = lista?.meta?.downlink;
    const tasaKbps = typeof downlink === "number" ? downlink * 1_000 : undefined;
    const conectado = mesh.status === "ready" || mesh.status === "degraded";
    const rssi = mesh.nodes.find((node) => !node.isSelf && typeof node.rssi === "number")?.rssi;

    if (conectado && mesh.transport === "serial") {
      vinculos.push({ transporte: "usb-serial", rssi });
    }
    if (conectado && mesh.transport === "daemon") {
      vinculos.push({ transporte: "wifi-mesh", rssi, tasaKbps });
    }
    return vinculos;
  }, [mesh.nodes, mesh.status, mesh.transport, signals]);

  const transporteBwp = useMemo(() => estadoTransporte(vinculosBwp), [vinculosBwp]);
  const transportesBwp = useMemo(
    () => transportesOrdenados(
      Object.keys(TRANSPORTES_BWP) as TransporteBwp[],
      transporteBwp.mejor ?? undefined,
    ),
    [transporteBwp.mejor],
  );

  // Adenda 149 · el botón «Señales por personalidad» era MUDO: no decía si ya
  // hay alguna regla propia guardada. Recorre «Todas las personalidades» (`*`)
  // + cada personalidad y cuenta las antenas con regla propia en ESTA neurona.
  // Lectura local sin red; se refresca en vivo con `subscribeNeuronPersona`.
  const [personaRules, setPersonaRules] = useState<{ antenas: number; personas: number }>({ antenas: 0, personas: 0 });
  useEffect(() => {
    const recount = () => {
      try {
        const deviceId = thisDeviceId();
        if (!deviceId) return setPersonaRules({ antenas: 0, personas: 0 });
        const antenas = new Set<string>();
        let personas = 0;
        for (const id of [ALL_PERSONAS, ...personaChips().map((p) => p.id)]) {
          const porAntena = getRawOverrides(deviceId, id).senales?.porAntena ?? {};
          const propias = Object.entries(porAntena).filter(([, r]) => r && Object.keys(r).length > 0);
          if (propias.length === 0) continue;
          personas += 1;
          for (const [antenaId] of propias) antenas.add(antenaId);
        }
        setPersonaRules({ antenas: antenas.size, personas });
      } catch {
        setPersonaRules({ antenas: 0, personas: 0 });
      }
    };
    recount();
    return subscribeNeuronPersona(recount);
  }, []);

  // Recomendación de app nativa para acceso completo al hardware (según el SO).
  const isTauri = !!tauriGlobal();
  const native = useMemo<NativeRecommendation>(() => recommendNative(detectPlatform()), []);

  // Voz de borde: sondear UNA vez (caché de 5 min) las capacidades de hardware
  // y de ahí el soporte supertonic y el nivel que hablaría en esta neurona.
  const [vozBorde, setVozBorde] = useState<{
    soporte: SoporteSupertonic;
    nivel: NivelVozSuptonica;
    runtimeDisponible: boolean;
    motivo?: string;
  } | null>(null);
  const [hablandoVoz, setHablandoVoz] = useState(false);
  useEffect(() => {
    let alive = true;
    void detectarCapacidades().then((c) => {
      if (!alive) return;
      const soporte = soporteSupertonic(c);
      const nivel = nivelParaVoz({
        supertonic: c.supertonic,
        mobile: c.movil,
        daemonLocal: c.daemonLocal,
      });
      const runtimeDisponible = soporte.disponible || nivel === "158-local";
      setVozBorde({
        soporte,
        nivel,
        runtimeDisponible,
        motivo: runtimeDisponible
          ? undefined
          : `${soporte.motivo ?? "Supertonic no está disponible"}; tampoco responde OmniVoice/1.58 local en 127.0.0.1:4500`,
      });
    });
    return () => { alive = false; };
  }, []);

  // Síntesis corta de prueba por el motor único; sin runtime queda desarmado.
  const probarVozBorde = async () => {
    if (hablandoVoz) return;
    setHablandoVoz(true);
    try {
      const ok = await hablar("Antenas de esta neurona listas. Voz de borde en marcha.", { contexto: "aviso" });
      if (!ok) toast("No se pudo sintetizar la voz en esta neurona");
    } finally {
      setHablandoVoz(false);
    }
  };

  // ══ Retícula SiO₂ (Ola 1012W): motor único compartido, sin UI propia. ══
  const estadoReticula = useMotorCristal();

  const runAction = async (sig: SignalSource, action: string) => {
    try {
      if (action === "Abrir Red Mesh") { setTab("redmesh"); return; }
      if (action === "App nativa") {
        window.open(native.links[0]?.url ?? "https://meshtastic.org/download/", "_blank", "noopener,noreferrer");
        return;
      }
      setBusy(sig.kind);
      if (action === "Conectar nodo Wi-Fi") {
        const host = await prompt({
          title: "Conectar nodo Wi-Fi",
          label: "IP o host del nodo Meshtastic en tu red (Wi-Fi/LAN):",
          defaultValue: "192.168.1.",
        });
        if (host && host.trim()) {
          await connectWifiNode(host.trim());
          toast.success("Conectando a la malla por Wi-Fi (nodo de tu red)…");
        }
      } else if (sig.kind === "mesh" || sig.kind === "serial" || sig.kind === "bluetooth") {
        const radio = sig.kind === "bluetooth" ? "ble" : sig.kind === "serial" ? "serial" : getConnectivitySettings().defaultRadio;
        await connectMesh(radio);
        toast.success("Conectando la malla…");
      } else if (sig.kind === "gps") {
        await new Promise<void>((resolve) => {
          const geo = fuenteGeolocalizacion();
          if (!geo) { toast.error("Este aparato no expone la ubicación"); resolve(); return; }
          geo.getCurrentPosition(
            (pos) => {
              const ok = setNeuronPosition(pos.coords.latitude, pos.coords.longitude);
              toast.success(ok ? "Ubicación fijada en esta neurona" : "Ubicación obtenida (conecta un radio para situarla en el radar)");
              resolve();
            },
            (e) => { toast.error(`No se pudo obtener la ubicación: ${motivoParaAviso(e)}`); resolve(); },
            { enableHighAccuracy: true, timeout: 8000 },
          );
        });
      } else if (sig.kind === "nfc") {
        type RegistroNdef = { recordType: string; data?: DataView };
        type LecturaNdef = { message: { records: RegistroNdef[] } };
        type LectorNdef = { scan: () => Promise<void>; onreading: ((e: LecturaNdef) => void) | null };
        const R = (window as unknown as { NDEFReader?: new () => LectorNdef }).NDEFReader;
        if (R) {
          const lector = new R();
          lector.onreading = (e) => {
            const dec = new TextDecoder();
            const textos = e.message.records
              .filter((r) => (r.recordType === "url" || r.recordType === "text") && r.data)
              .map((r) => dec.decode(r.data));
            const url = textos.find((t) => /^[a-z][a-z0-9+.-]*:/i.test(t));
            // Una etiqueta pasiva no trae firma que comprobar: se evalúa sin reputación (queda «sin historial»).
            const resultado = evaluarRecibido({
              tipo: url ? "enlace" : "tarjeta",
              emisor: { firmaValida: true },
              url,
              texto: textos.join("\n") || undefined,
            });
            setRecibidoNfc({ resultado, url });
          };
          await lector.scan();
          toast("Acerca una etiqueta NFC…");
        }
        else {
          const cap = describirCapacidad({ nfc: "ninguno", ble: typeof navigator !== "undefined" && "bluetooth" in navigator, pantalla: true });
          setRespaldoNfc({ vias: [cap.via, ...cap.respaldo].filter(Boolean).join(" → "), qr: "" });
          toast("Sin NFC en este aparato: usa el respaldo (BLE o QR)");
        }
      }
      if (montadaRef.current) {
        if (relecturaRef.current) clearTimeout(relecturaRef.current);
        relecturaRef.current = setTimeout(() => {
          relecturaRef.current = null;
          void Promise.resolve(detectSignals(meshRef.current)).then((r) => {
            if (montadaRef.current) setSignals(r);
          }).catch(() => undefined);
        }, 600);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo completar la acción");
    } finally {
      setBusy(null);
    }
  };

  const manejarAccionCercania = (accion: string, neuronaId: string) => {
    if (accion === "abrir_oferta_nodo" && tarjetaCerca) {
      const ofertas: OfertaNodo[] = tarjetaCerca.ofertas.map((o) => {
        const tipo = o as TipoOferta;
        return { tipo, titulo: o, destino: o };
      });
      setOfertaNodoAbierta({
        version: 1,
        tipo: "neurona",
        nombre: tarjetaCerca.neuronaId,
        ofertas,
        acciones: [],
        privacidad: { guarda: "nada", retencionDias: 0 },
        mapa: "privada",
      });
    }
  };

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-clip space-y-3">
      <LimiteDeFallo seccion="senales/motor-cristal" variante="invisible"><MotorCristalMount /></LimiteDeFallo>
      {/* Cabecera */}
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-white/85">
            <Antenna className="h-4 w-4 shrink-0 text-sky-300" /> Señales · antenas de la neurona
          </h2>
          <span className="shrink-0 text-[11px] text-white/45">{activeCtrl} controlables activas</span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-2xl font-bold text-sky-50">
              <Antenna className="h-6 w-6 text-sky-300" /> Señales
            </h1>
            <p className="mt-1 text-sm text-white/50">
              Todas las antenas de emisión y recepción de esta neurona, autodetectadas en tiempo real,
              con el radar de los nodos reales de la malla. Desde aquí llegas a la Red Mesh y a cada configuración.
            </p>
          </div>
          <Link href="/red-mesh" className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-200 transition-colors duration-200 hover:bg-emerald-500/20">
            <ExternalLink className="h-3 w-3 shrink-0" /> Red Mesh (mapa 3D)
          </Link>
        </div>
      )}

      {/* Pestañas: «Antenas y señales» · «Red Mesh» (Red Mesh integrada como
          pestaña dentro de Señales, con todas sus funciones · Adenda 101). */}
      <div className="flex flex-wrap items-center gap-1.5">
        {([
          ["antenas", "Antenas y señales", Antenna],
          ["redmesh", "Red Mesh", RadioTower],
          ["router", "Router", Router],
          ["vpn", "VPN", Shield], // VPN1223B
          ["mapa", "Mapa", MapIcon], // MAP1114B
        ] as const).map(([k, label, Ic]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors duration-200",
              tab === k
                ? "border-sky-400/40 bg-sky-500/15 text-sky-100"
                : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white/85",
            )}
          >
            <Ic className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
        {/* Adenda 149 · qué señales usa CADA personalidad de Aurora en esta
            neurona (drawer de sistemas de Astraura → pestaña «Señales»). */}
        {personaRules.antenas > 0 && (
          <span
            className="ml-auto inline-flex max-w-full items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200"
            title={`${personaRules.antenas} antena(s) tienen una regla propia en ${personaRules.personas} personalidad(es) de esta neurona (entrada/salida, ruta o apagado)`}
          >
            <span className="size-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden />
            {personaRules.antenas} {personaRules.antenas === 1 ? "antena" : "antenas"} con {personaRules.antenas === 1 ? "regla propia" : "reglas propias"}
          </span>
        )}
        <button
          type="button"
          onClick={() => openAstrauraConfig("senales")}
          title="Configura qué señales y antenas usa cada personalidad de Aurora en esta neurona"
          className={cn(
            "inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-1.5 text-[12px] font-medium text-fuchsia-100 transition-colors duration-200 hover:bg-fuchsia-500/20",
            personaRules.antenas === 0 && "ml-auto",
          )}
        >
          <UserCog className="h-3.5 w-3.5" /> Señales por personalidad
        </button>
      </div>

      {tab === "antenas" && (
      <>
      {/* Radar unificado: TODAS las señales reales detectadas (nodos LoRa por RF,
          faros del relé, neuronas de la cuenta, portadora IP, BLE, puertos serie)
          con su rango de precisión. Pulsar un blip abre su ficha completa. */}
      <LimiteDeFallo seccion="senales/mapa"><MapaSenales compacto={compact || undefined} onOpenMesh={() => setTab("redmesh")} /></LimiteDeFallo>

      {/* Retícula SiO₂ (panel de la malla cristalina): el sólido amorfo que
          comparten todas las neuronas de la cuenta, en tiempo real — estado
          vítreo, temperatura, puentes y «misma retícula en N de M». */}
      <LimiteDeFallo seccion="senales/reticula"><PanelReticula estado={estadoReticula} /></LimiteDeFallo>

      {/* Mapa de vías (MED1108B): por sistema, si funciona ahora, por qué medio y qué falta. Solo lectura. */}
      <LimiteDeFallo seccion="senales/mapa-vias"><PanelMapaViasVivo /></LimiteDeFallo>

      {/* Permisos de antenas: junto al panel de la retícula, el inventario
          honesto por medio y los permisos que da la persona, una vez. */}
      <LimiteDeFallo seccion="senales/permisos-antenas"><PermisosAntenas /></LimiteDeFallo>

      {/* Inventario completo de señales detectadas, por familia de antena, con
          acciones reales de interconexión/sincronización y estados vacíos. */}
      <LimiteDeFallo seccion="senales/antenas-detectadas"><DetectedSignalsPanel compact={compact} onOpenMesh={() => setTab("redmesh")} /></LimiteDeFallo>

      {/* Controles maestros: antena de malla local + internet público StarSeed +
          servidor activo + privacidad del radar público. Encendidos por defecto. */}
      <LimiteDeFallo seccion="senales/conectividad"><ConnectivityConfigPanel mode="account" compact={compact} title="Estado de señales de esta neurona" /></LimiteDeFallo>

      {/* Vínculos físicos disponibles para el mismo bus de señales. */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 text-[12px] font-semibold text-white/90">Transporte mesh · buildwithparallel</p>
          <span className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider",
            transporteBwp.online
              ? "bg-emerald-500/15 text-emerald-200"
              : "bg-white/[0.06] text-white/45",
          )}>
            {transporteBwp.online ? "en línea" : "sin vínculo"}
          </span>
          {transporteBwp.totalKbps > 0 && (
            <span className="ml-auto shrink-0 text-[10px] text-white/50">
              {transporteBwp.totalKbps.toLocaleString("es-MX")} kbps
            </span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {transportesBwp.map((transporte) => {
            const descripcion = TRANSPORTES_BWP[transporte];
            const activo = vinculosBwp.some((vinculo) => vinculo.transporte === transporte);
            return (
              <span
                key={transporte}
                title={`${descripcion.alcanceLectura} · latencia ${descripcion.latencia}${descripcion.requiereHardware ? " · requiere hardware" : ""}`}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10px]",
                  activo
                    ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                    : "border-white/10 bg-black/20 text-white/45",
                )}
              >
                {descripcion.etiqueta}
              </span>
            );
          })}
        </div>
      </div>

      {/* Inferencia local PAIR (nodos de la misma red) */}
      <LimiteDeFallo seccion="senales/inferencia"><PanelInferencia compact={compact} /></LimiteDeFallo>

      {/* Voz de borde: soporte suptónico/1.58 local según el hardware real y
          prueba de síntesis corta (desarmada con motivo si no hay runtime). */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex min-w-0 items-center gap-2 text-[12px] font-semibold text-white/90">
            <Volume2 className="h-4 w-4 shrink-0 text-sky-300" /> Voz de borde
          </p>
          {vozBorde && (
            <span className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider",
              vozBorde.runtimeDisponible
                ? "bg-emerald-500/15 text-emerald-200"
                : "bg-white/[0.06] text-white/45",
            )}>
              {ETIQUETA_NIVEL_VOZ[vozBorde.nivel]}
            </span>
          )}
          <button
            type="button"
            disabled={!vozBorde?.runtimeDisponible || hablandoVoz}
            onClick={() => void probarVozBorde()}
            title={vozBorde?.runtimeDisponible
              ? "Sintetiza una frase corta por el motor único Voz StarSeed"
              : (vozBorde?.motivo ?? "Midiendo el hardware de voz…")}
            className={cn(
              "ml-auto inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors",
              vozBorde?.runtimeDisponible
                ? "border-sky-500/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20"
                : "cursor-not-allowed border-white/10 bg-black/20 text-white/40",
              hablandoVoz && "opacity-50",
            )}
          >
            {hablandoVoz ? "Sintetizando…" : "Probar voz"}
          </button>
        </div>
        {!vozBorde?.runtimeDisponible && vozBorde?.motivo && (
          <p className="mt-1 text-[10px] leading-snug text-white/45">{vozBorde.motivo}</p>
        )}
      </div>

      {/* Estado de la malla web (funciona desde el navegador, sin hardware) */}
      <div className={cn("flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2",
        webMeshOn ? "border-emerald-400/25 bg-emerald-500/[0.06]" : "border-amber-400/25 bg-amber-500/[0.06]")}>
        <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold", webMeshOn ? "text-emerald-200" : "text-amber-200")}>
          <span className={cn("size-2 shrink-0 rounded-full", webMeshOn ? "bg-emerald-400 animate-pulse" : "bg-amber-400")} />
          {webMeshOn ? "Malla web activa" : "Malla web · inicia sesión"}
        </span>
        <span className="min-w-0 text-[10px] text-white/50">
          {webMeshOn ? "relé por servidor · funciona sin radio" : "con sesión, el relé web transmite sin radio"}
        </span>
        <span className="ml-auto shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-200">
          relé siempre on
        </span>
      </div>

      {/* Actividad de RED RECIBIDA de otras neuronas (bucle cerrado: publicar →
          almacenar → recibir por el feed público / relé). Panel completo y plegable;
          absorbe la antigua sección «Feed de red» (/red-feed, retirada el 2026-11-08).
          `/senales?vista=llegadas` lo abre y lo acerca a la vista. */}
      <LimiteDeFallo seccion="senales/actividad-red"><ActividadRedRecibida /></LimiteDeFallo>

      {/* Acceso completo con la app nativa (según el SO de esta neurona): lo que
          el navegador no permite (Wi-Fi/datos directos, BLE/serie en iOS/Firefox,
          antenas externas) lo desbloquea la app nativa de Meshtastic. */}
      <div className={cn("rounded-2xl border px-3 py-3",
        native.needed ? "border-emerald-400/30 bg-emerald-500/[0.06]" : "border-white/10 bg-white/[0.03]")}>
        <div className="flex items-start gap-2">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-white/90">
              {native.title}{native.needed ? " · recomendado" : ""}
            </p>
            <p className="mt-0.5 text-[10px] leading-snug text-white/55">{native.reason}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {native.links.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-200 transition-colors cursor-pointer hover:bg-emerald-500/20">
                  <Download className="h-3 w-3" />{l.label}
                </a>
              ))}
            </div>
            <p className="mt-1 text-[9px] text-white/40">Desbloquea: {native.unlocks.join(" · ")}</p>
          </div>
        </div>
      </div>

      {/* Rejilla de antenas autodetectadas */}
      <div className={cn("grid gap-2", compact ? "grid-cols-1" : "sm:grid-cols-2")}>
        {signals.map((sig) => {
          const Icon = ICON[sig.kind];
          const st = STATUS_META[sig.status];
          const disabled = sig.status === "unsupported" || sig.status === "off";
          return (
            <div key={sig.kind} className={cn("rounded-xl border px-3 py-2.5 transition-colors",
              sig.status === "active" ? "border-emerald-500/25 bg-emerald-500/[0.05]"
                : disabled ? "border-white/8 bg-white/[0.02] opacity-70" : "border-white/10 bg-white/[0.03]")}>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-2">
                  <Icon className={cn("h-4 w-4 shrink-0", sig.controllable ? "text-sky-300" : "text-white/40")} />
                  <span className="truncate text-[12px] font-semibold text-white/90">{sig.label}</span>
                </span>
                <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider", st.cls)}>
                  <span className={cn("size-1.5 rounded-full", st.dot)} /> {st.label}
                </span>
              </div>
              <p className="mt-1 text-[10px] leading-snug text-white/55">{sig.detail}</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[9px] text-white/40">{sig.bands}</span>
                <span className={cn("text-[8px] font-bold uppercase tracking-wider", sig.controllable ? "text-emerald-300/80" : "text-white/35")}>
                  {sig.controllable ? "emite/recibe" : "solo informa"}
                </span>
              </div>
              {sig.actions.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {sig.actions.map((a) => (
                    <button key={a} type="button" disabled={busy === sig.kind} onClick={() => void runAction(sig, a)}
                      className={cn("inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[9px] font-bold text-sky-200 transition-colors cursor-pointer hover:bg-sky-500/20",
                        busy === sig.kind && "opacity-50 cursor-wait")}>
                      {a}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="flex items-start gap-1.5 text-[10px] leading-snug text-white/35">
        <Wifi className="mt-0.5 h-3 w-3 shrink-0" />
        La malla corre DENTRO del OS (protocolo Meshtastic embebido) y funciona desde la web: el relé por
        servidor está SIEMPRE activo (dar y recibir justo para toda la red) y lleva tu tráfico aunque no
        tengas radio. El radio LoRa, GPS, Bluetooth, Serie y NFC se usan con tu permiso; Wi-Fi/datos llevan
        la malla por IP. Para radios directos y múltiples antenas simultáneas con permisos incluidos,
        instala la app de StarSeed OS (arriba) — sin apps externas.
      </p>
      </>
      )}

      {/* Pestaña Red Mesh — la página completa integrada aquí (mapa 3D, conexiones
          de radio, antenas/bandas, peers). La privacidad y el servidor viven en el
          panel maestro de la pestaña «Antenas» → sin ajustes duplicados. */}
      {tab === "redmesh" && <LimiteDeFallo seccion="senales/red-mesh"><RedMeshCenter embedded showMap={!compact} showPrivacy={false} hideHeader /></LimiteDeFallo>}

      {tab === "router" && <LimiteDeFallo seccion="senales/router"><RouterCenter /></LimiteDeFallo>}

      {respaldoNfc && (
        <div data-testid="respaldo-nfc" className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-white/80">
          <p>Vías para acercar sin NFC: {respaldoNfc.vias || "ninguna"}.</p>
          <input
            value={respaldoNfc.qr}
            onChange={(e) => {
              const r = qrATarjeta(e.target.value);
              setRespaldoNfc({ ...respaldoNfc, qr: e.target.value, leida: r.ok ? r.tarjeta.neuronaId : e.target.value ? r.motivo : undefined });
              if (r.ok) setTarjetaCerca(r.tarjeta);
            }}
            placeholder="Pega aquí el texto del QR (ssn1:…)"
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1"
          />
          {respaldoNfc.leida && <p>Tarjeta: {respaldoNfc.leida}</p>}
          <button type="button" className="cursor-pointer text-white/60 underline" onClick={() => setRespaldoNfc(null)}>Cerrar</button>
        </div>
      )}

      {/* NFC1126D — «Cercanía»: hoja «Cerca de ti» y registro de encuentros (vía NFC/BLE/QR, sin conexión). */}
      <LimiteDeFallo seccion="senales/cercania">
      <SeccionCercania
        propia={propiaCerca}
        ajena={tarjetaCerca}
        via="qr"
        relacion="cuenta_nueva"
        onAccion={manejarAccionCercania}
      />
      </LimiteDeFallo>
      {ofertaNodoAbierta && (
        <OfertaNodoDisplay
          config={ofertaNodoAbierta}
          onCerrar={() => setOfertaNodoAbierta(null)}
        />
      )}
      <LimiteDeFallo seccion="senales/ofertas"><AjustesOfertas /></LimiteDeFallo>
      <LimiteDeFallo seccion="senales/registro-vinculos"><RegistroYVinculos /></LimiteDeFallo>

      {recibidoNfc && (
        <VeredictoSeguridad
          resultado={recibidoNfc.resultado}
          onAbrir={() => {
            const { url } = recibidoNfc;
            setRecibidoNfc(null);
            if (url && /^https?:/i.test(url)) window.open(url, "_blank", "noopener,noreferrer");
          }}
          onRechazar={() => setRecibidoNfc(null)}
        />
      )}

      {tab === "vpn" && <LimiteDeFallo seccion="senales/vpn"><PanelVpn /></LimiteDeFallo>}

      {/* MAP1114B — pestaña «Mapa»: mis neuronas y las de mi cuenta sobre un mapa (fase 1). */}
      {tab === "mapa" && <LimiteDeFallo seccion="senales/pestana-mapa"><PestanaMapa compacto={compact || undefined} /></LimiteDeFallo>}
    </div>
  );
}

export default SignalsCenter;
