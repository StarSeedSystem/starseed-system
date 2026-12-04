"use client";

/**
 * OnboardingWizard — guía de creación de cuenta de StarSeed OS, narrada por
 * Astraura (la voz de Aurora). Multi-paso, en español, visual y amable.
 *
 * Es una guía DINÁMICA: el usuario solo acepta permisos y elige opciones; no
 * hay configuración manual obligatoria (los valores por defecto ya vienen
 * listos). Funciona para cuentas con correo, para inicios sin contraseña (OTP)
 * y para INVITADOS anónimos (sin correo). Un invitado puede, desde aquí, añadir
 * un correo para convertir su sesión en una cuenta plena conservando todo.
 *
 * Pasos: Bienvenida (voz/texto) → Identidad (@handle único) → Correos y
 * recuperación (dirección StarSeed + externos + teléfono) → Permisos →
 * Cerebros → Astraura local → Guía de la red. La biografía y las fotos se
 * piden DESPUÉS, en la ventana de perfil (VentanaPerfilInicial).
 *
 * Usa la capa de datos de @/lib/onboarding/onboarding (RLS por owner/user, así
 * que vale igual para invitados, que tienen un user.id real). Si el usuario
 * activa la voz, narra cada paso con Aurora (useAurora().speak). La narración de
 * texto ("explícame este paso") se apoya en @/ai/client/chat con la personalidad
 * de Aurora si hay un proveedor de IA activo; si no, degrada con elegancia.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { acentoDePaso, clasesAcento } from "@/lib/ui/acentos";
import { createClient } from "@/utils/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { StepCerebros, StepPermisos, StepNeurona, CorreosVinculados, aplicarPendiente } from "./steps-neurona";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useAurora } from "@/components/aurora/aurora-provider";
import { chat } from "@/ai/client/chat";
import { loadConfigs } from "@/ai/client/providerStore";
import { buildSystemPrompt, DEFAULT_PERSONALITY } from "@/lib/aurora/types";
import { marcarVozDelRito } from "@/lib/aurora/narracion-ventana";
import { marcarRitoActivo } from "@/lib/ui/rito-activo";
import { hablarRito, callarRito, instalarVozPropia, anticiparRito, VOZ_RITO_EVENT, type EstadoVozRito } from "@/lib/aurora/voz-rito";
import { terminarEtapa, navegarSuave, abandonarRito } from "@/lib/onboarding/director-rito";
import { cerrarBienvenida, recordarCierreLocal, recordarFinalizacionLocal } from "@/lib/onboarding/cerrar-bienvenida";
import { PasoAnimado, useDireccionPaso } from "@/components/movimiento/paso-animado";
import { ResumenGestos } from "@/components/onboarding/demo-gestos-hibridos";
import { PasoEscena } from "@/components/onboarding/paso-escena";
import { AreasExplicadas } from "@/components/onboarding/areas-explicadas";
import { StarSeedLoader } from "@/components/ui/starseed-loader";
import SelectorVozInicial from "@/components/onboarding/selector-voz-inicial";
import ElegirFondoInicial, { CATALOGO_FONDOS, FONDOS_OFICIALES, type OpcionFondoInicial } from "@/components/onboarding/elegir-fondo-inicial";
import type { OrigenAnadirFondo } from "@/lib/onboarding/fondo-inicial";
import { EXTENSION_SET, MAX_SET_BYTES, importarSet } from "@/lib/appearance/sets-fondo";
import {
  DIAS_APLAZAMIENTO_FONDO, VERSION_CATALOGO_FONDOS, catalogoFondoAlDia, debeMostrarElegirFondo,
} from "@/lib/onboarding/fondo-inicial";
import { IconoStarSeed } from "@/components/onboarding/icono-starseed";
import {
  getOnboarding,
  saveOnboarding,
  isHandleAvailable,
  isValidHandle,
  sanitizeHandle,
  suggestHandles,
  claimProfile,
  suggestEmailVariants,
  isEmailAvailable,
  isValidStarseedAddress,
  claimStarseedEmail,
  getStarseedIdentity,
  setRecovery,
  requestVerification,
  confirmVerification,
  type RecoveryMethod,
  type ChannelStatus,
} from "@/lib/onboarding/onboarding";
import { marcarNeuronaConfigurada } from "@/lib/onboarding/primer-arranque";
import {
  Sparkles,
  Mic,
  Type as TypeIcon,
  AtSign,
  Mail,
  ShieldCheck,
  Image as ImageIcon,
  Compass,
  Check,
  ChevronRight,
  ChevronLeft,
  Loader2,
  Wand2,
  Send,
  MessageCircle,
  Phone,
  BadgeCheck,
  CircleDashed,
  Brain,
  BookOpen,
  Network,
  Dna,
  Landmark,
  GraduationCap,
  Clapperboard,
  Vote,
  PenSquare,
  Globe,
  Link2,
  Lock,
  UserPlus,
  Volume2,
  Cpu,
  Library,
  Users,
  Palette,
  Monitor,
  RadioTower,
  UserCircle,
  type LucideIcon,
} from "lucide-react";

// ── narraciones de Astraura por paso ─────────────────────────────────────
/** (FON1126Ab) «Añadir» del paso «Elige tu fondo»: abre el selector de archivos y valida el set
 * (`.starseed-fondo.json`) con el catálogo instalado. Cancelar o un archivo malo no rompe el rito. */
async function anadirFondo(origen: OrigenAnadirFondo): Promise<OpcionFondoInicial | null> {
  if (origen === "libreria") {
    return await seleccionarFondoDeLibreria();
  }
  const { cargarCatalogo } = await import("@/lib/appearance/catalogo-shaders");
  const archivo = await new Promise<File | null>((resolver) => {
    const entrada = document.createElement("input");
    entrada.type = "file";
    entrada.accept = `${EXTENSION_SET},.json,application/json`;
    entrada.onchange = () => resolver(entrada.files?.[0] ?? null);
    entrada.oncancel = () => resolver(null);
    entrada.click();
  });
  if (!archivo) return null;
  if (archivo.size > MAX_SET_BYTES) { toast.error("Ese archivo pesa demasiado para ser un fondo."); return null; }
  const r = importarSet(await archivo.text(), { catalogo: await cargarCatalogo() });
  if (!r.ok) { toast.error(`No es un fondo válido: ${r.motivos[0] ?? "formato desconocido"}`); return null; }
  return { id: r.set.id, nombre: r.set.nombre, set: r.set };
}

/** Selector de fondos publicados de la Librería (repo fondos-shaders). */
async function seleccionarFondoDeLibreria(): Promise<OpcionFondoInicial | null> {
  const { FONDO_SHADER_REPO } = await import("@/lib/library/packages");
  const paquetesFondo = FONDO_SHADER_REPO.packages.filter((p) => p.kind === "design" && p.payload.setFondo);
  return await new Promise((resolver) => {
    const contenedor = document.createElement("div");
    contenedor.innerHTML = `
      <div style="position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.8);font-family:system-ui;">
        <div style="background:#111;border:1px solid #333;border-radius:16px;padding:24px;max-width:520px;max-height:80vh;overflow:auto;color:#fff;">
          <h2 style="margin:0 0 16px;font-size:18px;">Añadir desde la Librería</h2>
          <p style="margin:0 0 16px;font-size:13px;color:#aaa;">Elige un fondo publicado para añadirlo a tu catálogo.</p>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px;">
            ${paquetesFondo.map((p) => `
              <button data-id="${p.id}" style="background:#1a1a2e;border:1px solid #2a2a4a;border-radius:12px;padding:12px;cursor:pointer;text-align:left;transition:border-color .2s;">
                <div style="font-weight:600;font-size:13px;margin-bottom:4px;">${p.name}</div>
                <div style="font-size:11px;color:#888;">${p.description.slice(0,80)}…</div>
              </button>
            `).join("")}
          </div>
          <button id="cancelar" style="margin-top:16px;width:100%;padding:10px;border-radius:8px;border:1px solid #444;background:transparent;color:#aaa;cursor:pointer;">Cancelar</button>
        </div>
      </div>
    `;
    document.body.appendChild(contenedor);
    const dialogo = contenedor.firstElementChild as HTMLElement;
    const limpiar = () => { document.body.removeChild(contenedor); resolver(null); };
    dialogo.querySelectorAll("button[data-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id")!;
        const pkg = paquetesFondo.find((p) => p.id === id)!;
        const setFondo = pkg.payload.setFondo as any;
        document.body.removeChild(contenedor);
        resolver({
          id: pkg.id,
          nombre: pkg.name,
          set: {
            formato: "starseed-fondo.v1" as const,
            version: 1,
            id: pkg.id,
            nombre: pkg.name,
            autor: pkg.author,
            licencias: ["MIT"],
            base: null,
            capas: [
              { id: "shader-1", kind: "shader", visible: true, opacity: 1, blend: "normal", preset: { components: setFondo.components, structureVersion: setFondo.structureVersion }, position: { x: 0, y: 0, width: 1, height: 1 }, rotation: 0, mask: null },
            ],
            creado: new Date().toISOString(),
          } as any,
        });
      });
    });
    dialogo.querySelector("#cancelar")?.addEventListener("click", limpiar);
    dialogo.addEventListener("click", (e) => { if (e.target === dialogo) limpiar(); });
    document.addEventListener("keydown", function esc(e) { if (e.key === "Escape") { document.removeEventListener("keydown", esc); limpiar(); } });
  });
}

const STEP_NARRATION: Record<number, string> = {
  0: "Hola, soy Astraura. Te doy la bienvenida a StarSeed. Voy a guiarte para dejar tu cuenta lista: solo aceptas y eliges, yo me encargo del resto. Puedo acompañarte por voz o seguimos en texto, como prefieras.",
  1: "Primero tu cuenta: tu nombre oficial y un @handle único en la red. Te propongo opciones y todo se puede editar después.",
  2: "Tus correos: tu dirección StarSeed interna, los correos externos que quieras vincular —el primero será tu recuperación— y un teléfono por si pierdes el acceso.",
  3: "Permisos de este dispositivo: te recomiendo micrófono y notificaciones para hablar conmigo y no perderte nada. Aquí también puedes vincular las carpetas y almacenamientos que quieras que conozca.",
  4: "Ahora tus cerebros y dónde viven sus memorias: enlazo solas las carpetas que acabas de vincular y elegimos el enrutamiento entre la nube StarSeed y esta neurona.",
  5: "Configuremos mi presencia en esta neurona: ya analicé tu equipo y elegí el motor y el modelo que mejor le sientan. Tú decides; todo se puede cambiar en Ajustes.",
  6: "Te muestro las áreas de la red: cómo vincular, conectar, crear, publicar y usar cada una.",
};

const STEPS = [
  { key: "bienvenida", label: "Bienvenida", icon: Sparkles },
  { key: "identidad", label: "Cuenta y nombre", icon: AtSign },
  // (Ola 227) Correos y recuperación se piden UNA sola vez, en un solo paso:
  // el correo de recuperación es el primer correo externo vinculado.
  { key: "correos", label: "Correos y recuperación", icon: Mail },
  // (Adenda 193) Permisos VA ANTES que cerebros: las carpetas y almacenamientos
  // que se vinculan ahí se heredan solos en el paso siguiente, enlazados al
  // cerebro principal. Al revés no había nada que heredar.
  { key: "permisos", label: "Permisos y carpetas", icon: Lock },
  { key: "cerebros", label: "Memorias y almacenamiento", icon: Brain },
  { key: "neurona", label: "Astraura local", icon: Cpu },
  { key: "guia", label: "Guía de la red", icon: Compass },
] as const;

export type AreaTip = {
  path: string;
  label: string;
  icon: LucideIcon;
  tip: string;
  accent: string;
};

export const AREAS: AreaTip[] = [
  { path: "/agent", label: "Agente · Aurora", icon: Brain, accent: "text-fuchsia-300", tip: "Usar: configura tu IA y habla con Aurora por voz o texto." },
  { path: "/protomolecula", label: "Protomolécula", icon: Dna, accent: "text-purple-300", tip: "Crear: imagen, audio, vídeo y 3D en moléculas vivas de átomos." },
  { path: "/memorias", label: "Memorias", icon: BookOpen, accent: "text-amber-300", tip: "Crear: guarda notas, ideas y archivos; vincúlalos en baúles." },
  { path: "/cerebro", label: "Cerebro", icon: Network, accent: "text-cyan-300", tip: "Conectar: un cerebro por cuenta con memorias, neuronas y permisos." },
  { path: "/decisiones", label: "Decisiones", icon: Vote, accent: "text-emerald-300", tip: "Publicar: propón y vota decisiones de la red." },
  { path: "/network/politics", label: "Política", icon: Landmark, accent: "text-blue-300", tip: "Publicar: propón, debate con enmiendas y vota con voto líquido." },
  { path: "/network/education", label: "Educación", icon: GraduationCap, accent: "text-teal-300", tip: "Aprender: mapa del conocimiento, estudio con Aurora e insignias." },
  { path: "/network/culture", label: "Cultura", icon: Clapperboard, accent: "text-violet-300", tip: "Crear: publica, mira el directo, agenda y entra al Multiverso." },
  { path: "/pizarra", label: "Pizarra", icon: PenSquare, accent: "text-violet-300", tip: "Crear: dibuja y co-crea ideas en un lienzo compartido." },
  { path: "/navegador", label: "Navegador", icon: Globe, accent: "text-sky-300", tip: "Usar: explora la red y descubre contenidos y nodos." },
  { path: "/conexiones", label: "Conexiones", icon: Link2, accent: "text-pink-300", tip: "Vincular: enlaza personas, grupos y servicios externos." },
  { path: "/correos", label: "Correos · @star.seed", icon: Mail, accent: "text-indigo-300", tip: "Usar: tu correo interno @star.seed y vincula correos externos (DNS/sync)." },
  { path: "/seguridad", label: "Seguridad", icon: Lock, accent: "text-rose-300", tip: "Usar: gestiona claves, recuperación y privacidad." },
  { path: "/library", label: "Librería y Biblioteca", icon: Library, accent: "text-yellow-300", tip: "Crear: catálogo de la red; tu Biblioteca guarda referencias, no copias." },
  { path: "/genesis", label: "Genesis · PoliGenesis", icon: Wand2, accent: "text-fuchsia-300", tip: "Usar: pide cambios con tus palabras y ve la propuesta antes." },
  { path: "/hub", label: "Hub · Comunidades", icon: Users, accent: "text-teal-300", tip: "Conectar: únete a comunidades y nodos territoriales (Sanghas)." },
  { path: "/crear", label: "Crear · Lienzo Universal", icon: Palette, accent: "text-lime-300", tip: "Crear: publica entidades únicas que se referencian, no se duplican." },
  { path: "/profile", label: "Perfil", icon: UserCircle, accent: "text-orange-300", tip: "Usar: tus facetas públicas (cívica, artística, profesional) de la cuenta." },
  { path: "/escritorios", label: "Escritorios", icon: Monitor, accent: "text-purple-300", tip: "Usar: tu espacio principal con widgets, apps y el OmniDock." },
  { path: "/red-mesh", label: "Redes mesh", icon: RadioTower, accent: "text-red-300", tip: "Conectar: tus aparatos forman una malla, con o sin internet." },
];

export default function OnboardingWizard({ onClose }: { onClose?: () => void }) {
  const router = useRouter();
  const aurora = useAurora();

  const [open, setOpen] = useState(true);
  const [step, setStep] = useState(0);
  // Sentido del último cambio de paso (avanzar/retroceder) para la transición.
  const direccionPaso = useDireccionPaso(step);
  const [voiceStarted, setVoiceStarted] = useState(false);

  // invitado (sesión anónima) → puede convertir a cuenta plena añadiendo correo
  const [isGuest, setIsGuest] = useState(false);
  const [upgradeEmail, setUpgradeEmail] = useState("");
  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [upgradeSent, setUpgradeSent] = useState(false);

  // identidad
  const [fullName, setFullName] = useState("");
  const [handle, setHandle] = useState("");
  const [handleState, setHandleState] = useState<"idle" | "checking" | "ok" | "taken" | "invalid">("idle");
  const [handleSuggestions, setHandleSuggestions] = useState<string[]>([]);
  const [profileSaved, setProfileSaved] = useState(false);

  // correo StarSeed
  const [emailVariants, setEmailVariants] = useState<string[]>([]);
  const [address, setAddress] = useState("");
  const [emailState, setEmailState] = useState<"idle" | "checking" | "ok" | "taken" | "invalid">("idle");
  const [emailClaimed, setEmailClaimed] = useState(false);

  // recuperación (el correo es el primer correo EXTERNO vinculado — Ola 227)
  const [recEmail, setRecEmail] = useState("");
  const [recPhone, setRecPhone] = useState("");
  const [recMethod, setRecMethod] = useState<RecoveryMethod>("telegram");
  const [channels, setChannels] = useState<Record<string, ChannelStatus>>({});
  const [pendingCode, setPendingCode] = useState<{ channel: RecoveryMethod | "email"; code: string } | null>(null);
  const [codeInput, setCodeInput] = useState("");

  // narración por IA
  const [astrauraText, setAstrauraText] = useState<string>(STEP_NARRATION[0]);
  // (Adenda 200) Modo de la bienvenida: sin elegir · voz · texto. Antes el
  // booleano `voiceStarted` hacía que «texto» pareciera preseleccionado.
  const [modoInicio, setModoInicio] = useState<null | "voz" | "texto">(null);
  // (Adenda 211) Qué está sonando DE VERDAD: la voz del navegador, el motor
  // por <audio>, o nada. Sin esto el usuario se queda mirando en silencio sin
  // saber si falla el sistema o su equipo.
  const [vozReal, setVozReal] = useState<EstadoVozRito | null>(null);
  const [instalandoVoz, setInstalandoVoz] = useState(false);
  const [progresoVoz, setProgresoVoz] = useState(0);
  const [thinking, setThinking] = useState(false);
  const [busy, setBusy] = useState(false);
  // (FSH1018J) El paso «Elige tu fondo» solo sale si toca: perfil nuevo, una vez
  // para cuentas existentes o cuando el catálogo trae novedades. Nunca bloquea.
  const [mostrarFondo, setMostrarFondo] = useState(false);
  const [versionFondoVista, setVersionFondoVista] = useState<number | null>(null);

  const handleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emailTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── carga inicial del estado ──
  useEffect(() => {
    (async () => {
      const ob = await getOnboarding();
      setVoiceStarted(!!ob.voice_started);
      // (FSH1018J) Estado guardado del paso «Elige tu fondo»: versión vista,
      // si ya eligió y el aplazamiento de «Ahora no». Las cuentas antiguas no
      // tienen estas claves (migración implícita: se tratan como «nunca lo vio»).
      const pasos = (ob.steps ?? {}) as Record<string, unknown>;
      const vistaFondo = typeof pasos.fondoVersionVista === "number" ? pasos.fondoVersionVista : null;
      setVersionFondoVista(vistaFondo);
      setMostrarFondo(debeMostrarElegirFondo({
        esPerfilNuevo: !ob.completed,
        yaEligio: pasos.fondoYaElegio === true,
        versionCatalogoVista: vistaFondo,
        versionCatalogoActual: VERSION_CATALOGO_FONDOS,
        aplazadoHasta: typeof pasos.fondoAplazadoHasta === "string" ? pasos.fondoAplazadoHasta : null,
        ahora: new Date(),
      }));
      // (Adenda 190) REANUDACIÓN: si el rito quedó a medias (sesión reiniciada,
      // pestaña cerrada…), se retoma EXACTAMENTE en el paso donde se quedó.
      try {
        const last = Number((ob.steps as Record<string, unknown> | undefined)?.last);
        if (!ob.completed && Number.isFinite(last) && last > 0) {
          setStep(Math.min(Math.max(0, Math.trunc(last)), STEPS.length - 1));
        }
      } catch { /* arranca desde el inicio */ }
      const id = await getStarseedIdentity();
      if (id) {
        if (id.address) { setAddress(id.address); setEmailClaimed(true); }
        if (id.recovery?.email) setRecEmail(id.recovery.email);
        if (id.recovery?.phone) setRecPhone(id.recovery.phone);
        if (id.recovery?.method) setRecMethod(id.recovery.method);
        if (id.verified) setChannels({ ...id.verified });
      }
      // (Adenda 191) El correo externo se pide UNA sola vez: si ya se vinculó
      // (en el registro o en el paso Correos), Recuperación lo PRE-RELLENA.
      if (!id?.recovery?.email) {
        try {
          const { listAccountEmails } = await import("@/lib/mail/starseed-mail");
          const ext = (await listAccountEmails()).find((e) => String(e.kind) === "external");
          if (ext?.address) setRecEmail((prev) => prev || ext.address);
        } catch { /* sin vinculados aún */ }
      }
      // Prefill de datos ya guardados en el perfil (datos REALES, owner-scoped).
      try {
        const sb = createClient();
        const { data: au } = await sb.auth.getUser();
        const me = au?.user;
        if (me) {
          // ¿Es invitado anónimo? Entonces ofrecemos convertir a cuenta plena.
          setIsGuest(!!(me as { is_anonymous?: boolean }).is_anonymous && !me.email);
            const { data: prof } = await sb
            .from("profiles")
            .select("display_name,handle")
            .eq("user_id", me.id)
            .single();
          if (prof) {
            const row = prof as Record<string, unknown>;
            if (row.display_name) setFullName(String(row.display_name));
            if (row.handle) { setHandle(String(row.handle)); setProfileSaved(true); }
          }
        }
      } catch { /* prefill best-effort */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // (Ola 227) Primer plano ritual: mientras la bienvenida está abierta, ni el
  // dock, ni las cortinas/bordes Trinity ni la paleta de comandos pueden salir.
  useEffect(() => {
    marcarRitoActivo("bienvenida", open);
    return () => marcarRitoActivo("bienvenida", false);
  }, [open]);

  // (Adenda 211) Escucha el resultado real de cada intento de hablar.
  useEffect(() => {
    const on = (e: Event) => setVozReal((e as CustomEvent<EstadoVozRito>).detail);
    window.addEventListener(VOZ_RITO_EVENT, on);
    return () => window.removeEventListener(VOZ_RITO_EVENT, on);
  }, []);

  // (Adenda 217) El daemon de voz se duerme tras unos minutos sin uso y
  // relanzar su servidor cuesta ~20 s. Mientras el rito esté abierto, se le
  // mantiene despierto: así la siguiente frase no paga ese arranque.
  useEffect(() => {
    let abierto = true;
    let parar: (() => void) | null = null;
    // (Ola 227) Precalienta el motor neuronal en segundo plano: así la primera
    // frase del rito ya puede salir por la voz neural, no por la del navegador.
    // No bloquea: el clic «Con voz» sigue siendo el gesto que habilita el audio.
    void import("@/lib/aurora/motor-voz")
      .then((m) => { if (abierto) void m.precalentarMotorNeural(); })
      .catch(() => null);
    void import("@/lib/aurora/motor-local")
      .then((m) => { if (abierto) parar = m.mantenerCaliente(() => abierto); })
      .catch(() => null);
    // Y la INTRO se sintetiza ya, antes de que pulses nada: para cuando
    // elijas «Con voz», Astraura tiene su saludo listo y suena al instante.
    anticiparRito([STEP_NARRATION[0]]);
    return () => { abierto = false; parar?.(); };
  }, []);

  // (Adenda 217) ANTICIPACIÓN: mientras lees este paso, el motor local ya
  // sintetiza los dos siguientes. Al llegar, la voz sale al instante.
  useEffect(() => {
    if (!voiceStarted) return;
    anticiparRito([STEP_NARRATION[step + 1], STEP_NARRATION[step + 2]].filter(Boolean) as string[]);
  }, [step, voiceStarted]);

  // ── narración de Astraura al cambiar de paso ──
  useEffect(() => {
    const base = STEP_NARRATION[step] || "";
    setAstrauraText(base);
    if (voiceStarted) {
      // Solo se narra lo que está en pantalla AHORA: hablar sustituye, no encola.
      if (!hablarRito(base) && aurora?.speak) {
        try { aurora.speak(base); } catch { /* */ }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // ── disponibilidad de @handle (debounced) ──
  useEffect(() => {
    if (handleTimer.current) clearTimeout(handleTimer.current);
    const h = handle.trim();
    if (!h) { setHandleState("idle"); return; }
    if (!isValidHandle(h)) { setHandleState("invalid"); return; }
    setHandleState("checking");
    handleTimer.current = setTimeout(async () => {
      const ok = await isHandleAvailable(h);
      setHandleState(ok ? "ok" : "taken");
      if (!ok) setHandleSuggestions(suggestHandles(fullName, h));
    }, 450);
    return () => { if (handleTimer.current) clearTimeout(handleTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle]);

  // ── disponibilidad de dirección StarSeed (debounced) ──
  useEffect(() => {
    if (emailTimer.current) clearTimeout(emailTimer.current);
    const a = address.trim().toLowerCase();
    if (!a) { setEmailState("idle"); return; }
    if (!isValidStarseedAddress(a)) { setEmailState("invalid"); return; }
    setEmailState("checking");
    emailTimer.current = setTimeout(async () => {
      const ok = await isEmailAvailable(a);
      setEmailState(ok ? "ok" : "taken");
    }, 450);
    return () => { if (emailTimer.current) clearTimeout(emailTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  const closeAll = useCallback(() => {
    setOpen(false);
    onClose?.();
  }, [onClose]);

  // (FSH1018J) Elegir o aplazar el fondo deja rastro EN LA CUENTA: así el paso
  // aparece una sola vez y, cuando suba `VERSION_CATALOGO_FONDOS`, vuelve con
  // las novedades. Guardar nunca bloquea el rito.
  const guardarFondo = useCallback(async () => {
    setMostrarFondo(false);
    setVersionFondoVista(VERSION_CATALOGO_FONDOS);
    await saveOnboarding({ steps: { fondoYaElegio: true, fondoVersionVista: VERSION_CATALOGO_FONDOS } });
  }, []);

  const aplazarFondo = useCallback(async (hasta: string) => {
    setMostrarFondo(false);
    await saveOnboarding({ steps: { fondoAplazadoHasta: hasta } });
  }, []);

  // (Ola 227) «Ir a <área>» desde la guía: cierra el rito y navega al área.
  const irA = useCallback((path: string) => {
    closeAll();
    router.push(path);
  }, [closeAll, router]);

  // ── empezar con voz (Aurora) ──
  const startVoice = useCallback(async () => {
    try {
      aurora?.setEnabled?.(true);
      setVoiceStarted(true);
      await saveOnboarding({ voice_started: true });
      const intro = STEP_NARRATION[0];
      setAstrauraText(intro);
      // (Adenda 208) El rito habla YA, por el motor del navegador: el `speak()`
      // general prueba antes la cadena OSS por red y eso se oye como silencio.
      marcarVozDelRito(true);
      anticiparRito([STEP_NARRATION[1], STEP_NARRATION[2]].filter(Boolean) as string[]);
      if (hablarRito(intro)) {
        // sonando al instante
      } else if (aurora?.supported && aurora?.speak) {
        aurora.speak(intro);
      } else {
        toast.message("Tu navegador no soporta voz", {
          description: "Seguimos en texto. Aurora narrará por escrito.",
        });
      }
    } catch {
      toast.error("No pude iniciar la voz de Aurora.");
    }
  }, [aurora]);

  // ── volver a leer en voz alta el texto actual de Astraura ──
  const speakCurrent = useCallback(() => {
    if (!aurora?.speak) {
      toast.message("Voz no disponible", { description: "Tu navegador no soporta la voz de Aurora." });
      return;
    }
    try {
      aurora.setEnabled?.(true);
      if (!hablarRito(astrauraText)) aurora.speak(astrauraText);
      setVoiceStarted(true);
    } catch { /* */ }
  }, [aurora, astrauraText]);

  // ── "explícame este paso" (chat-powered, con fallback) ──
  const explainStep = useCallback(async () => {
    setThinking(true);
    const fallback = STEP_NARRATION[step] || "Sigamos con tu configuración.";
    try {
      const hasProvider = loadConfigs().some((c) => c.enabled);
      if (!hasProvider) {
        setAstrauraText(fallback);
        if (voiceStarted && aurora?.speak) aurora.speak(fallback);
        return;
      }
      const stepLabel = STEPS[step]?.label || "este paso";
      const guestCtx = isGuest
        ? " El usuario entró como invitado (sin cuenta); anímale con calidez a que, si quiere, añada un correo para conservar todo, pero deja claro que es opcional."
        : "";
      const res = await chat({
        messages: [
          { role: "system", content: buildSystemPrompt(aurora?.activePersonality || DEFAULT_PERSONALITY) },
          {
            role: "user",
            content: `Eres Astraura, guía de StarSeed. Explica de forma breve, cálida y clara (2-3 frases, español, para leer en voz alta) el paso de onboarding "${stepLabel}". El usuario solo acepta y elige; no hay que configurar nada a mano.${guestCtx} No uses listas ni markdown.`,
          },
        ],
        temperature: 0.6,
      });
      const reply = (res?.text || "").replace(/\[\[goto:[^\]]+\]\]/gi, "").trim() || fallback;
      setAstrauraText(reply);
      if (voiceStarted && aurora?.speak) aurora.speak(reply);
    } catch {
      setAstrauraText(fallback);
      if (voiceStarted && aurora?.speak) aurora.speak(fallback);
    } finally {
      setThinking(false);
    }
  }, [step, voiceStarted, aurora, isGuest]);

  // ── invitado → cuenta plena: añade un correo a la sesión anónima ──
  // Supabase enlaza el correo al MISMO usuario (mismo user.id), así que el
  // invitado conserva su identidad, @handle y datos al confirmar el enlace.
  const upgradeGuest = useCallback(async () => {
    const addr = upgradeEmail.trim();
    if (!addr) { toast.error("Escribe un correo para tu cuenta."); return; }
    setUpgradeBusy(true);
    try {
      const sb = createClient();
      const emailRedirectTo = typeof window !== "undefined" ? window.location.origin : undefined;
      const { error } = await sb.auth.updateUser(
        { email: addr },
        emailRedirectTo ? { emailRedirectTo } : undefined,
      );
      if (error) {
        const m = (error.message || "").toLowerCase();
        if (m.includes("already")) toast.error("Ese correo ya tiene cuenta. Inicia sesión con él.");
        else toast.error(error.message || "No se pudo añadir el correo.");
        return;
      }
      setUpgradeSent(true);
      // Prefill útil: usa ese correo también como recuperación.
      if (!recEmail) setRecEmail(addr);
      toast.success("Te enviamos un enlace para confirmar tu correo.");
    } catch (e) {
      toast.error((e as Error)?.message || "No se pudo añadir el correo.");
    } finally {
      setUpgradeBusy(false);
    }
  }, [upgradeEmail, recEmail]);

  // ── acciones por paso ──
  const doClaimProfile = useCallback(async (): Promise<boolean> => {
    setBusy(true);
    const res = await claimProfile({ fullName, handle: handle.trim().toLowerCase() });
    setBusy(false);
    if (!res.ok) { toast.error(res.error || "No se pudo guardar el perfil."); return false; }
    setProfileSaved(true);
    toast.success("Identidad creada en la red.");
    // pre-sugerir variantes de correo
    setEmailVariants(suggestEmailVariants(handle, fullName));
    return true;
  }, [fullName, handle]);

  const doClaimEmail = useCallback(async (): Promise<boolean> => {
    const a = address.trim().toLowerCase();
    if (!a) return true; // opcional
    setBusy(true);
    const res = await claimStarseedEmail(a, [a]);
    setBusy(false);
    if (!res.ok) { toast.error(res.error || "No se pudo reclamar la dirección."); return false; }
    setEmailClaimed(true);
    toast.success("Dirección StarSeed reservada.");
    return true;
  }, [address]);

  const doSetRecovery = useCallback(async (): Promise<boolean> => {
    if (!recEmail && !recPhone) return true; // opcional
    setBusy(true);
    const res = await setRecovery({ email: recEmail || undefined, phone: recPhone || undefined, method: recMethod });
    setBusy(false);
    if (!res.ok) { toast.error(res.error || "No se pudo guardar la recuperación."); return false; }
    toast.success("Recuperación registrada.");
    return true;
  }, [recEmail, recPhone, recMethod]);

  const doVerify = useCallback(async (channel: RecoveryMethod | "email") => {
    setBusy(true);
    const ticket = await requestVerification(channel);
    setBusy(false);
    if (!ticket.ok) { toast.error(ticket.error || "No se pudo iniciar la verificación."); return; }
    setChannels((c) => ({ ...c, [channel]: ticket.status }));
    if (ticket.code) {
      setPendingCode({ channel, code: ticket.code });
      setCodeInput("");
    }
    toast.message(ticket.live ? "Verificación enviada" : "Flujo registrado", {
      description: ticket.note,
    });
  }, []);

  const doConfirmCode = useCallback(async () => {
    if (!pendingCode) return;
    setBusy(true);
    const res = await confirmVerification(pendingCode.channel, codeInput, pendingCode.code);
    setBusy(false);
    if (!res.ok) { toast.error(res.error || "Código incorrecto."); return; }
    setChannels((c) => ({ ...c, [pendingCode.channel]: "verificado" }));
    setPendingCode(null);
    setCodeInput("");
    toast.success("Canal verificado.");
  }, [pendingCode, codeInput]);

  // ── navegación entre pasos (con guardas por paso) ──
  const canAdvance = useMemo(() => {
    if (step === 1) return profileSaved || (handleState === "ok" && fullName.trim().length > 0);
    return true;
  }, [step, profileSaved, handleState, fullName]);

  const next = useCallback(async () => {
    // ejecuta la acción de persistencia del paso antes de avanzar
    if (step === 1 && !profileSaved) {
      const ok = await doClaimProfile();
      if (!ok) return;
    }
    if (step === 2) {
      // (Ola 227) Paso fundido «Correos y recuperación»: se reclama la
      // dirección StarSeed y se guarda la recuperación en el mismo Continuar.
      if (address.trim() && !emailClaimed) {
        const ok = await doClaimEmail();
        if (!ok) return;
      }
      // (Ola 228) La recuperación es SALVABLE: sin correo externo elegido ni
      // teléfono no hay nada que guardar y «Continuar» no puede bloquearse.
      if (recEmail || recPhone) {
        const ok = await doSetRecovery();
        if (!ok) return;
      }
    }
    // (Ola 221) Los pasos Permisos, Cerebros y Neurona tienen recomendaciones
    // que antes solo se aplicaban con su botón «Aceptar»: «Continuar» las
    // aplica también. Si fallan, se avisa y se avanza igualmente (fail-open).
    if (step === 3 || step === 4 || step === 5) {
      try {
        await aplicarPendiente(step);
      } catch {
        toast.warning("No pude aplicar esta recomendación ahora; sigo adelante y puedes ajustarlo luego en Ajustes.");
      }
    }
    if (step < STEPS.length - 1) {
      setStep((s) => s + 1);
      await saveOnboarding({ steps: { last: step + 1 } });
    }
  }, [step, profileSaved, address, emailClaimed,         doClaimProfile, doClaimEmail, doSetRecovery, recEmail, recPhone]);

  const prev = useCallback(() => setStep((s) => Math.max(0, s - 1)), []);

  const finish = useCallback(async () => {
    setBusy(true);
    // (FON1129) Primero la marca LOCAL por cuenta (la sesión se lee del almacén, sin red): si la nube
    // está en pausa o no guarda, esta cuenta no vuelve a ver la bienvenida en este aparato.
    try {
      const { data } = await createClient().auth.getSession();
      recordarFinalizacionLocal(data?.session?.user?.id, typeof window !== "undefined" ? window.localStorage : null);
    } catch { /* sin sesión local: el guardado de la cuenta sigue */ }
    await saveOnboarding({ completed: true, steps: { last: STEPS.length - 1 } });
    setBusy(false);
    // (Adenda 192) El rito YA incluye el paso «Astraura local»: esta neurona
    // queda marcada como configurada aunque el usuario haya pasado el paso sin
    // pulsar «Aceptar» — si no, la alta corta de neurona (NeuronSetup) volvía a
    // preguntar lo mismo nada más terminar la bienvenida.
    try { marcarNeuronaConfigurada(); } catch { /* */ }
    toast.success("¡Bienvenida completada!");
    closeAll();
    // (Ola 247 · 2026-09-05) ORDEN pedido: bienvenida → sistemas → perfil →
    // guía. Ya no se dejan marcas sueltas ni se recarga con location.assign:
    // el DIRECTOR del rito (director-rito.ts) es la única máquina de estados.
    // Cerrar «bienvenida» avanza a «sistemas» y la ventana de sistemas se abre
    // sola porque pregunta «¿es mi turno?». La navegación es SUAVE (router), con
    // reserva dura solo si el push no llega.
    terminarEtapa("bienvenida");
    navegarSuave(router, "/escritorios");
  }, [closeAll, router]);

  const skip = useCallback(async () => {
    // (Ola 221) «Saltar por ahora» = POSPUESTO, no completado: así puede
    // reabrirse desde la guía/Ajustes y la lógica de «sin terminar» lo trata
    // como pendiente sin reabrirlo en bucle.
    // (DSB1010 · 2026-10-10) La X y Esc hacen lo mismo (`cerrarBienvenida`): se oculta
    // PRIMERO, se abandona el rito de esta pestaña (una recarga ya no la reabre) y queda
    // pospuesta EN LA CUENTA, así que tampoco reaparece en otros medios.
    const guardado = await cerrarBienvenida({
      callarVoz: callarRito,
      ocultar: closeAll,
      // (INT1010D) La sesión se lee del almacén local (sin red): si la cuenta no se puede leer
      // mañana (freno de consumo), este aparato recuerda igual que ya la cerró.
      recordarLocal: () => {
        void createClient().auth.getSession().then(({ data }) => {
          recordarCierreLocal(data?.session?.user?.id, typeof window !== "undefined" ? window.localStorage : null);
        }).catch(() => { /* sin sesión: nada que recordar */ });
      },
      abandonarRito,
      guardar: saveOnboarding,
    });
    toast(guardado
      ? "Bienvenida cerrada. La retomas cuando quieras desde la guía o Ajustes."
      : "Bienvenida cerrada. No pude guardarlo en tu cuenta ahora mismo: en otro dispositivo podría aparecer una vez más.");
  }, [closeAll]);

  const progress = Math.round(((step + 1) / STEPS.length) * 100);
  const StepIcon = STEPS[step].icon;
  // (Ola 227) Acento Trinity del paso actual: icono, progreso y Continuar.
  const clPaso = clasesAcento(acentoDePaso(STEPS[step].key));

  // Bloque reutilizable: "convertir invitado en cuenta plena" (correo opcional).
  const GuestUpgrade = (
    <div className="rounded-2xl border border-fuchsia-500/25 bg-fuchsia-950/15 p-3.5 text-left space-y-2">
      <div className="flex items-center gap-2">
        <UserPlus className="w-4 h-4 text-fuchsia-300" />
        <span className="text-[12px] font-semibold text-white/90">Estás explorando como invitado</span>
        <Badge variant="outline" className="text-[9px] border-fuchsia-400/40 text-fuchsia-200">invitado</Badge>
      </div>
      <p className="text-[11.5px] text-white/60 leading-snug">
        Puedes usar todo ya mismo. Si quieres <b className="text-white/85">conservar tu cuenta</b> y entrar desde otros dispositivos,
        añade un correo: enlazaremos tu sesión actual (misma identidad y datos) a una cuenta plena.
      </p>
      {upgradeSent ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/10 px-3 py-2 text-[12px] text-emerald-300 flex items-center gap-2">
          <BadgeCheck className="w-4 h-4 shrink-0" /> Te enviamos un enlace a {upgradeEmail}. Ábrelo para confirmar tu cuenta.
        </div>
      ) : (
        <div className="flex gap-2">
          <Input
            type="email"
            value={upgradeEmail}
            onChange={(e) => setUpgradeEmail(e.target.value)}
            placeholder="tu@correo.com"
            className="bg-white/5"
          />
          <Button size="sm" disabled={upgradeBusy || !upgradeEmail} onClick={upgradeGuest} className="shrink-0 gap-1 bg-gradient-to-r from-fuchsia-600 to-cyan-600 hover:from-fuchsia-500 hover:to-cyan-500 text-white">
            {upgradeBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Guardar cuenta
          </Button>
        </div>
      )}
      <p className="text-[10.5px] text-white/40">Es opcional: puedes seguir como invitado y añadir el correo cuando quieras.</p>
    </div>
  );

  // (Adenda 190) Un clic FUERA no cierra el rito: nadie lo pierde sin querer.
  // (DSB1010 · 2026-10-10) La X común del OS y Esc SÍ lo cierran: antes la X se veía (la
  // regla que escondía los `button.absolute` ya no la encontraba desde la X nueva del
  // 2026-09-25) y no hacía nada. Cerrar = «Saltar por ahora»: pospuesto en la cuenta.
  return (
    <Dialog open={open} onOpenChange={(abierto) => { if (!abierto) void skip(); }}>
      <DialogContent
        className="w-[95vw] sm:max-w-2xl max-h-[92dvh] gap-0 overflow-hidden p-0"
        onInteractOutside={(e) => e.preventDefault()}
        data-bienvenida=""
      >
        {/* ── (Adenda 201) BANDA SUPERIOR ─────────────────────────────────────
            Antes el título, el subtítulo y la barra de progreso se apilaban
            pegados al borde del diálogo. Ahora es una banda propia con aire,
            resplandor de aurora detrás y una línea que la separa del cuerpo:
            el mismo lenguaje que las demás ventanas de la guía. */}
        <div className="relative shrink-0 overflow-hidden border-b border-white/10 px-5 pb-4 pt-6 sm:px-7 sm:pt-7">
          <div
            aria-hidden
            className="pointer-events-none absolute -left-16 -top-24 h-56 w-72 rounded-full bg-fuchsia-500/20 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-28 h-56 w-72 rounded-full bg-cyan-400/15 blur-3xl"
          />

          {/* (Adenda 202) Eje central: emblema, título y paso se alinean al
              centro, como el resto de la ventana. */}
          <DialogHeader className="relative items-center pr-0 text-center">
            <IconoStarSeed />
            <DialogTitle className="mt-3 text-center text-[17px] leading-tight sm:text-lg">
              Bienvenida · Guía de StarSeed con Astraura
            </DialogTitle>
            <DialogDescription className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-[12px]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 font-medium text-white/70">
                <StepIcon className={cn("h-3 w-3", clPaso.texto)} aria-hidden />
                Paso {step + 1} de {STEPS.length}
              </span>
              <span className="text-white/55">{STEPS[step].label}</span>
            </DialogDescription>
          </DialogHeader>

          {/* progreso · el tramo actual late para saber dónde estás */}
          <div className="relative mt-4 flex items-center gap-1" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            {STEPS.map((s, i) => {
              // (Ola 227) Cada segmento usa el acento de SU paso: más variedad,
              // menos fucsia/cian repetido.
              const clSeg = clasesAcento(acentoDePaso(s.key));
              return (
                <div
                  key={s.key}
                  className={cn(
                    "h-1.5 flex-1 rounded-full transition-all duration-300",
                    i < step && cn("bg-gradient-to-r opacity-70", clSeg.degradado),
                    i === step && cn("bg-gradient-to-r shadow-md", clSeg.degradado),
                    i > step && "bg-white/10",
                  )}
                />
              );
            })}
          </div>
        </div>

        {/* ── CUERPO (lo único que hace scroll) ───────────────────────────── */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-7">

        {/* narración de Astraura */}
        <div className="relative overflow-hidden rounded-2xl border border-fuchsia-400/20 bg-gradient-to-br from-fuchsia-500/[0.09] via-purple-500/[0.04] to-transparent p-4 text-center">
          <span className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-fuchsia-500 to-cyan-400 shadow-[0_0_18px_-4px_rgba(217,70,239,0.7)]">
            <Wand2 className="h-4 w-4 text-white" />
          </span>
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center justify-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-fuchsia-300/75">
              Astraura
              {voiceStarted && (
                vozReal === "muda" || vozReal === "instalable"
                  ? <Badge variant="outline" className="border-amber-400/40 text-[9px] text-amber-200">sin sonido</Badge>
                  : vozReal === "preparando"
                    ? <Badge variant="outline" className="border-cyan-400/40 text-[9px] text-cyan-200">preparando voz…</Badge>
                    : <Badge variant="outline" className="border-fuchsia-400/40 text-[9px] text-fuchsia-200">voz activa</Badge>
              )}
            </div>
            <p className="mx-auto max-w-md text-[13.5px] leading-relaxed text-white/85">{astrauraText}</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={explainStep}
                disabled={thinking}
                className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/[0.07] px-2.5 py-1 text-[11px] text-cyan-200/90 transition-colors hover:border-cyan-400/50 hover:text-cyan-100 disabled:opacity-50"
              >
                {thinking ? <Loader2 className="h-3 w-3 animate-spin" /> : <MessageCircle className="h-3 w-3" />}
                Explícame este paso
              </button>
              {aurora?.supported && (
                <button
                  onClick={speakCurrent}
                  className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-fuchsia-400/25 bg-fuchsia-500/[0.07] px-2.5 py-1 text-[11px] text-fuchsia-200/90 transition-colors hover:border-fuchsia-400/50 hover:text-fuchsia-100"
                >
                  <Volume2 className="h-3 w-3" /> Escuchar
                </button>
              )}
            </div>
          </div>
        </div>

        {/* (Adenda 216) Escena viva del paso: enseña lo que ese paso HACE, en
            vez de dejar un icono quieto. Se reinicia al cambiar de paso. */}
        <PasoEscena paso={STEPS[step].key} />

        {/* contenido por paso, con transición direccional entre pasos: el paso
            nuevo entra de canto (3D) desde el lado hacia el que se avanza, y al
            volver atrás el giro se invierte (PasoAnimado · 2026-09-25). */}
        <div className="min-h-[260px]">
          <PasoAnimado clave={STEPS[step].key} direccion={direccionPaso}>
          {/* 0 · Bienvenida */}
          {step === 0 && (
            <div className="space-y-5 py-1">
              {/* (Adenda 200) Bienvenida rediseñada: la elección de MODO va
                  primero, en dos tarjetas iguales y grandes; el timbre de la voz
                  solo aparece si eliges voz. Antes convivían en la misma fila un
                  panel con cinco controles y un botón suelto — desequilibrado y
                  apretado. */}
              {/* Portada: semilla con órbita — el emblema de StarSeed, no un
                  icono suelto en el vacío. */}
              <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent px-5 py-7 text-center">
                <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-48 w-48 rounded-full bg-fuchsia-500/20 blur-3xl" />
                <div aria-hidden className="pointer-events-none absolute -bottom-24 right-0 h-48 w-48 rounded-full bg-cyan-400/12 blur-3xl" />

                <span className="relative mx-auto mb-4 flex h-16 w-16 items-center justify-center">
                  <span aria-hidden className="absolute inset-0 rounded-full border border-fuchsia-400/30" />
                  <span aria-hidden className="absolute inset-[-8px] rounded-full border border-cyan-400/15" />
                  <span aria-hidden className="absolute inset-[-8px] animate-spin rounded-full border border-transparent border-t-cyan-300/50 [animation-duration:6s]" />
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-tr from-fuchsia-500 via-purple-500 to-cyan-400 shadow-[0_0_30px_-6px_rgba(217,70,239,0.8)]">
                    <Sparkles className="h-5 w-5 text-white" aria-hidden />
                  </span>
                </span>

                <h2 className="relative bg-gradient-to-r from-fuchsia-200 via-purple-200 to-cyan-200 bg-clip-text text-2xl font-bold text-transparent sm:text-[28px]">
                  Te damos la bienvenida a StarSeed
                </h2>
                <p className="relative mx-auto mt-2.5 max-w-sm text-[13px] leading-relaxed text-white/60">
                  Una red abierta y segura. Astraura te acompaña paso a paso: solo aceptas y eliges.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-transparent to-white/12" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">
                  ¿Cómo prefieres empezar?
                </span>
                <span aria-hidden className="h-px flex-1 bg-gradient-to-l from-transparent to-white/12" />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => { setModoInicio("voz"); void startVoice(); }}
                  aria-pressed={modoInicio === "voz"}
                  className={cn(
                    "group relative overflow-hidden rounded-2xl border p-5 text-center transition-all duration-200",
                    "hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400/60",
                    modoInicio === "voz"
                      ? "border-fuchsia-400/70 bg-gradient-to-br from-fuchsia-500/[0.16] to-fuchsia-500/[0.04] shadow-[0_0_34px_-8px_rgba(217,70,239,0.6)]"
                      : "border-white/10 bg-white/[0.02] hover:border-fuchsia-400/40 hover:bg-white/[0.045]",
                  )}
                >
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-fuchsia-500/20 opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
                  />
                  <span className={cn(
                    "relative mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border transition-colors",
                    modoInicio === "voz"
                      ? "border-fuchsia-400/50 bg-fuchsia-500/20"
                      : "border-fuchsia-400/25 bg-fuchsia-500/10 group-hover:border-fuchsia-400/45",
                  )}>
                    <Mic className="h-5 w-5 text-fuchsia-200" aria-hidden />
                  </span>
                  <span className="relative block text-[15.5px] font-semibold">Con voz</span>
                  <span className="relative mx-auto mt-1 block max-w-[15rem] text-[12px] leading-snug text-white/55">
                    Astraura te lo cuenta en voz alta y te escucha.
                  </span>
                  {modoInicio === "voz" && (
                    <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-fuchsia-500/25">
                      <Check className="h-3 w-3 text-fuchsia-200" aria-hidden />
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => { setModoInicio("texto"); setVoiceStarted(false); setAstrauraText(STEP_NARRATION[0]); }}
                  aria-pressed={modoInicio === "texto"}
                  className={cn(
                    "group relative overflow-hidden rounded-2xl border p-5 text-center transition-all duration-200",
                    "hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60",
                    modoInicio === "texto"
                      ? "border-cyan-400/70 bg-gradient-to-br from-cyan-500/[0.16] to-cyan-500/[0.04] shadow-[0_0_34px_-8px_rgba(34,211,238,0.55)]"
                      : "border-white/10 bg-white/[0.02] hover:border-cyan-400/40 hover:bg-white/[0.045]",
                  )}
                >
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-cyan-400/20 opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
                  />
                  <span className={cn(
                    "relative mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border transition-colors",
                    modoInicio === "texto"
                      ? "border-cyan-400/50 bg-cyan-500/20"
                      : "border-cyan-400/25 bg-cyan-500/10 group-hover:border-cyan-400/45",
                  )}>
                    <TypeIcon className="h-5 w-5 text-cyan-200" aria-hidden />
                  </span>
                  <span className="relative block text-[15.5px] font-semibold">En texto</span>
                  <span className="relative mx-auto mt-1 block max-w-[15rem] text-[12px] leading-snug text-white/55">
                    Lees a tu ritmo. Puedes activar la voz cuando quieras.
                  </span>
                  {modoInicio === "texto" && (
                    <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500/25">
                      <Check className="h-3 w-3 text-cyan-200" aria-hidden />
                    </span>
                  )}
                </button>
              </div>

              {/* El timbre solo aparece cuando eliges voz: una decisión cada vez. */}
              {modoInicio === "voz" && (
                <div className="animate-in fade-in-0 slide-in-from-top-2 relative overflow-hidden rounded-2xl border border-fuchsia-400/25 bg-gradient-to-br from-fuchsia-500/[0.07] to-transparent p-4 duration-300 sm:p-5">
                  <span aria-hidden className="pointer-events-none absolute -left-12 -top-12 h-40 w-40 rounded-full bg-fuchsia-500/12 blur-3xl" />
                  <div className="relative">
                    <SelectorVozInicial onElegir={() => startVoice()} />
                  </div>
                </div>
              )}

              {/* (FSH1018J) Paso «Elige tu fondo»: el fondo actual sigue primero
                  y debajo; sets oficiales y catálogo se pueden combinar para el
                  perfil y las apps. Se puede aplazar sin bloquear el rito. */}
              {mostrarFondo && (
                <div className="animate-in fade-in-0 slide-in-from-top-2 relative overflow-hidden rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-cyan-500/[0.07] to-transparent p-4 duration-300 sm:p-5">
                  <span aria-hidden className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-cyan-500/12 blur-3xl" />
                  <div className="relative space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold text-white/95">Elige cómo se ve tu StarSeed</span>
                      <span className="rounded-full border border-white/15 px-2 py-0.5 text-[12px] text-white/65">
                        {catalogoFondoAlDia(versionFondoVista, VERSION_CATALOGO_FONDOS)
                          ? "Sin fondos nuevos"
                          : "Hay fondos nuevos"}
                      </span>
                    </div>
                    <ElegirFondoInicial
                      oficiales={FONDOS_OFICIALES}
                      catalogo={CATALOGO_FONDOS}
                      perfilId={handle || "perfil"}
                      onGuardar={guardarFondo}
                      onAplazar={aplazarFondo}
                      onAnadir={anadirFondo}
                      onPersonalizar={async (o) => o}
                    />
                    <p className="text-center text-[12px] leading-snug text-white/60">
                      Con «Ahora no» te lo volvemos a preguntar dentro de {DIAS_APLAZAMIENTO_FONDO} días. También puedes seguir con la guía sin elegir nada.
                    </p>
                  </div>
                </div>
              )}

              {/* Invitado: convertir a cuenta plena (opcional) */}
              {isGuest && GuestUpgrade}

              {/* Permisos / qué deja lista esta guía — sin configuración manual */}
              <div className="mt-1 rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-center sm:p-5">
                <div className="mb-3 flex items-center justify-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-emerald-400/25 bg-emerald-500/10">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden />
                  </span>
                  <span className="text-[12px] font-semibold text-white/85">Qué prepara esta guía contigo</span>
                </div>
                <ul className="mx-auto max-w-md space-y-2.5 text-[12px] leading-snug text-white/60">
                  <li className="flex items-start justify-center gap-2.5 text-center">
                    <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-fuchsia-400/20 bg-fuchsia-500/10">
                      <AtSign className="h-3 w-3 text-fuchsia-300" aria-hidden />
                    </span>
                    <span>Tu identidad en la red: nombre y un <b className="text-white/80">@handle</b> único (sugerido, editable).</span>
                  </li>
                  <li className="flex items-start justify-center gap-2.5 text-center">
                    <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-cyan-400/20 bg-cyan-500/10">
                      <Mail className="h-3 w-3 text-cyan-300" aria-hidden />
                    </span>
                    <span>Tu dirección interna <b className="text-white/80">@star.seed</b> (opcional, también puedes crearla luego).</span>
                  </li>
                  <li className="flex items-start justify-center gap-2.5 text-center">
                    <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-violet-400/20 bg-violet-500/10">
                      <ImageIcon className="h-3 w-3 text-violet-300" aria-hidden />
                    </span>
                    <span>Foto de perfil, portada y bio (opcionales, editables cuando quieras).</span>
                  </li>
                  <li className="flex items-start justify-center gap-2.5 text-center">
                    <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-rose-400/20 bg-rose-500/10">
                      <Lock className="h-3 w-3 text-rose-300" aria-hidden />
                    </span>
                    <span>Solo aceptas y eliges: no hay que configurar nada a mano. Tus datos son tuyos y privados por defecto.</span>
                  </li>
                </ul>
              </div>
              {/* (Adenda 211) Aviso HONESTO: `speak()` no falla cuando el motor
                  de voz del navegador está muerto — simplemente no suena. Si
                  ninguna de las dos vías ha producido sonido, se dice, en vez
                  de dejar al usuario esperando una voz que no va a llegar. */}
              {/* (Adenda 212) La voz del navegador puede estar MUERTA aunque el
                  equipo tenga audio y el navegador enumere voces: `speak()` no
                  falla, simplemente no suena. Cuando eso pasa se ofrece la voz
                  propia de Astraura, que sintetiza en el propio equipo y suena
                  por audio normal. La descarga la decides tú: son ~80 MB y no se
                  disparan a hurtadillas. */}
              {vozReal === "instalable" && (
                <div className="rounded-2xl border border-amber-400/30 bg-amber-500/[0.07] p-4 text-left">
                  <p className="text-[12px] font-semibold text-amber-100">Trae la voz propia de Astraura</p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-white/65">
                    Astraura no depende de las voces del sistema: tiene la <b className="text-white/85">suya</b>, cuantizada
                    a <b className="text-white/85">1,58 bits</b>, que se sintetiza en tu propio equipo <b className="text-white/85">en CPU</b> —
                    sin GPU, sin internet y sonando igual en cualquier dispositivo, sea un Mac, un Windows, un Linux o un
                    móvil. Las voces del sistema solo cubren el hueco mientras tanto, y en cada equipo suenan distinto.
                    Se descarga una vez (~80 MB) y queda para siempre.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      disabled={instalandoVoz}
                      onClick={async () => {
                        setInstalandoVoz(true);
                        setProgresoVoz(0);
                        await instalarVozPropia(astrauraText, setProgresoVoz);
                        setInstalandoVoz(false);
                      }}
                      className="gap-1.5 bg-gradient-to-r from-amber-600 to-fuchsia-600 text-white hover:from-amber-500 hover:to-fuchsia-500"
                    >
                      {instalandoVoz
                        ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Trayendo su voz…</>
                        : <><Volume2 className="h-3.5 w-3.5" /> Traer la voz de Astraura</>}
                    </Button>
                    <span className="text-[10.5px] text-white/45">O sigue en texto: no pierdes nada de la guía.</span>
                  </div>
                  {/* La semilla girando con el porcentaje real de la descarga. */}
                  {instalandoVoz && (
                    <div className="mt-3 flex justify-center">
                      <StarSeedLoader
                        tamano="sm"
                        progreso={progresoVoz}
                        etiqueta="Trayendo la voz de Astraura a este equipo"
                      />
                    </div>
                  )}
                </div>
              )}
              {vozReal === "muda" && (
                <div className="rounded-2xl border border-amber-400/30 bg-amber-500/[0.07] p-3.5 text-left">
                  <p className="text-[12px] font-semibold text-amber-100">No he conseguido que suene la voz aquí</p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-white/65">
                    Lo he intentado por todas las vías: la voz del sistema, el motor configurado y la voz propia de
                    Astraura. Tu equipo tiene audio, así que lo más probable es que el motor de voz del navegador se
                    haya colgado — suele arreglarse cerrándolo y volviéndolo a abrir. Sigo contigo por texto.
                  </p>
                </div>
              )}
              {!aurora?.supported && (
                <p className="text-[11px] text-amber-300/70">Nota: tu navegador podría no soportar voz; en ese caso Astraura narra por texto.</p>
              )}
            </div>
          )}

          {/* 1 · Identidad */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid gap-1.5">
                <label className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">Nombre completo <span className="text-rose-300">*</span></label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Tu nombre y apellidos" className="bg-white/5" />
              </div>
              <div className="grid gap-1.5">
                <label className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">@handle único en la red <span className="text-rose-300">*</span></label>
                <div className="relative">
                  <AtSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
                  <Input
                    value={handle}
                    onChange={(e) => setHandle(sanitizeHandle(e.target.value))}
                    placeholder="tu_handle"
                    className="bg-white/5 pl-9 pr-9"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    {handleState === "checking" && <Loader2 className="w-4 h-4 animate-spin text-white/40" />}
                    {handleState === "ok" && <Check className="w-4 h-4 text-emerald-400" />}
                    {(handleState === "taken" || handleState === "invalid") && <CircleDashed className="w-4 h-4 text-rose-400" />}
                  </div>
                </div>
                <div className="text-[11px] min-h-[16px]">
                  {handleState === "ok" && <span className="text-emerald-400">¡Disponible! @{handle} es tuyo.</span>}
                  {handleState === "taken" && <span className="text-rose-400">Ese @handle ya está en uso.</span>}
                  {handleState === "invalid" && <span className="text-amber-400">3-20 caracteres: a-z, 0-9, _</span>}
                  {handleState === "idle" && <span className="text-white/30">Tu identidad pública en StarSeed.</span>}
                </div>
                {handleState === "taken" && handleSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {handleSuggestions.map((s) => (
                      <button key={s} onClick={() => setHandle(s)} className="px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-[11px] text-cyan-200 hover:bg-cyan-500/20">
                        @{s}
                      </button>
                    ))}
                  </div>
                )}
                {fullName.trim() && handleState === "idle" && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="text-[11px] text-white/40 mr-1">Sugerencias:</span>
                    {suggestHandles(fullName).slice(0, 4).map((s) => (
                      <button key={s} onClick={() => setHandle(s)} className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[11px] text-white/70 hover:bg-white/10">
                        @{s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {profileSaved && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/10 px-3 py-2 text-[12px] text-emerald-300 flex items-center gap-2">
                  <BadgeCheck className="w-4 h-4" /> Identidad guardada como @{handle}.
                </div>
              )}
              <p className="text-[11px] text-white/40">Solo el nombre y el @handle son obligatorios. Todo lo demás es opcional y editable.</p>
            </div>
          )}

          {/* 2 · Correo StarSeed + recuperación (Ola 227/228: un solo paso) */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/10 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2 text-[12px] text-cyan-100/90">
                  <Mail className="w-4 h-4 mt-0.5 shrink-0 text-cyan-300" />
                  <span>
                    Tu dirección <b>@star.seed</b> es tu nombre de correo <b>dentro</b> de la red StarSeed.
                    Funciona ya entre cuentas del ecosistema: el correo interno se enruta directo a tu bandeja,
                    sin depender de un proveedor externo.
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white/80 mb-0.5">
                      <Network className="w-3.5 h-3.5 text-cyan-300" /> Cómo funciona dentro
                    </div>
                    <p className="text-[11px] text-white/55 leading-snug">
                      Cada dirección tiene su enrutado interno (mx, puertos, routing) con valores por defecto ya listos.
                      No necesitas tocar nada para enviar y recibir entre cuentas StarSeed.
                    </p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white/80 mb-0.5">
                      <Link2 className="w-3.5 h-3.5 text-fuchsia-300" /> Vincular correo externo
                    </div>
                    <p className="text-[11px] text-white/55 leading-snug">
                      Puedes enlazar correos externos (Gmail, etc.) a tu cuenta y activar la sincronización ↔ externo
                      mediante DNS/proveedor. El interno funciona ya; el externo se conecta cuando lo configures.
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] text-cyan-200/60"><i>Honesto:</i> el envío/recepción externo real requiere DNS + proveedor; el interno @star.seed ya está activo.</span>
                  <Link href="/correos" className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 shrink-0">
                    Gestionar correos <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
              {/* (Adenda 189) Correos REALES vinculados a la cuenta + alta de
                  externo, aquí mismo — sin salir del rito de iniciación.
                  (Ola 228) El chip «Recuperación» ES la fuente única del
                  correo de recuperación: lo que aquí se elige es exactamente
                  lo que doSetRecovery guarda (`recEmail`). */}
              {isGuest && GuestUpgrade}
              <CorreosVinculados
                recuperacion={{ elegida: recEmail, onElegir: setRecEmail }}
                onVerificar={(addr) => { setRecEmail(addr); void doVerify("email"); }}
              />
              {recEmail && (
                <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/10 px-3 py-2 text-[12px] text-emerald-200/90 flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  Correo de recuperación: <b className="truncate">{recEmail}</b>
                  <ChannelBadge status={channels.email} live={false} pendingLabel="registrado" />
                </div>
              )}

              {/* Teléfono + método de confirmación (opcional) */}
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-3">
                <div className="grid gap-1.5">
                  <label className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">Teléfono (recuperación, opcional)</label>
                  <Input value={recPhone} onChange={(e) => setRecPhone(e.target.value)} placeholder="+34 600 000 000" className="bg-white/5" />
                </div>
                <div className="grid gap-1.5">
                  <label className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">Método de confirmación</label>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { id: "telegram", label: "Telegram", icon: MessageCircle, live: true },
                      { id: "whatsapp", label: "WhatsApp", icon: Phone, live: false },
                      { id: "sms", label: "SMS", icon: Phone, live: false },
                    ] as { id: RecoveryMethod; label: string; icon: typeof Phone; live: boolean }[]).map((m) => {
                      const Icon = m.icon;
                      const sel = recMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          onClick={() => setRecMethod(m.id)}
                          className={cn(
                            "cursor-pointer p-2.5 rounded-xl border-2 text-left transition-all",
                            sel ? "border-emerald-400 bg-emerald-500/10" : "border-white/10 hover:border-white/30 bg-white/[0.02]",
                          )}
                        >
                          <Icon className="w-4 h-4 mb-1 text-emerald-300" />
                          <div className="text-[12px] font-semibold">{m.label}</div>
                          <div className={cn("text-[10px]", m.live ? "text-emerald-400/70" : "text-amber-300/70")}>
                            {m.live ? "registrable" : "pendiente de proveedor"}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Button size="sm" variant="outline" disabled={(!recPhone && recMethod !== "telegram") || busy} onClick={() => doVerify(recMethod)} className="gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> Verificar por {recMethod}
                    </Button>
                    <ChannelBadge status={channels[recMethod]} live={recMethod === "telegram"} pendingLabel={recMethod === "telegram" ? "registrado" : "pendiente"} />
                  </div>
                </div>

                {/* Flujo de verificación con código: sigue alcanzable desde los
                    botones «Verificar» de cada correo externo y de método. */}
                {pendingCode && (
                  <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/10 p-3 space-y-2">
                    <div className="text-[12px] text-cyan-200/80">
                      Flujo registrado para <b>{pendingCode.channel}</b>. No se envía a un proveedor externo todavía;
                      para completar el flujo, introduce el código generado: <b className="font-mono">{pendingCode.code}</b>
                    </div>
                    <div className="flex gap-2">
                      <Input value={codeInput} onChange={(e) => setCodeInput(e.target.value)} placeholder="Código de 6 dígitos" className="bg-white/5 font-mono" />
                      <Button size="sm" disabled={busy || !codeInput} onClick={doConfirmCode} className="shrink-0">Confirmar</Button>
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-white/40">
                  Hoy: <b>Telegram</b> y <b>correo externo</b> se registran como canal de recuperación. <b>SMS</b> y <b>WhatsApp</b> quedan <i>pendientes de proveedor</i>. Todo es opcional.
                </p>
              </div>
              {emailVariants.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">Variantes sugeridas</label>
                  <div className="flex flex-wrap gap-1.5">
                    {emailVariants.map((v) => (
                      <button
                        key={v}
                        onClick={() => setAddress(v)}
                        className={cn(
                          "px-2.5 py-1 rounded-full border text-[12px] transition-colors",
                          address === v ? "border-cyan-400 bg-cyan-500/15 text-cyan-100" : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10",
                        )}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid gap-1.5">
                <label className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">O escribe tu dirección</label>
                <div className="relative">
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value.toLowerCase())}
                    placeholder="algo@star.seed"
                    className="bg-white/5 pr-9 font-mono"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    {emailState === "checking" && <Loader2 className="w-4 h-4 animate-spin text-white/40" />}
                    {emailState === "ok" && <Check className="w-4 h-4 text-emerald-400" />}
                    {(emailState === "taken" || emailState === "invalid") && <CircleDashed className="w-4 h-4 text-rose-400" />}
                  </div>
                </div>
                <div className="text-[11px] min-h-[16px]">
                  {emailState === "ok" && <span className="text-emerald-400">Disponible.</span>}
                  {emailState === "taken" && <span className="text-rose-400">Esa dirección ya está tomada.</span>}
                  {emailState === "invalid" && <span className="text-amber-400">Debe terminar en @star.seed</span>}
                </div>
              </div>
              {emailClaimed && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/10 px-3 py-2 text-[12px] text-emerald-300 flex items-center gap-2">
                  <BadgeCheck className="w-4 h-4" /> {address} reservada.
                </div>
              )}
              <p className="text-[11px] text-white/40">Puedes omitir este paso y crear o vincular tu dirección más tarde en <Link href="/correos" className="text-cyan-300/80 hover:text-cyan-200 underline underline-offset-2">/correos</Link>.</p>
            </div>
          )}

          {/* 3-5 · Permisos · Cerebros · Astraura local (Adenda 188) — el
              agente de integración analiza el dispositivo y recomienda. Los
              índices coinciden con STEPS y con `registrarAplicar` (3/4/5), así
              «Continuar» aplica la recomendación pendiente de cada paso. */}
          {step === 3 && <StepPermisos />}

          {step === 4 && <StepCerebros />}

          {step === 5 && <StepNeurona />}

          {/* 6 · Guía de la red */}
          {step === 6 && (
            <div className="space-y-3">
              <p className="text-sm text-white/60">
                Estas son las áreas de StarSeed. Cada tarjeta te dice cómo vincular, conectar, crear, publicar o usar. Ábrelas cuando quieras.
              </p>
              {isGuest && !upgradeSent && (
                <div className="rounded-xl border border-fuchsia-500/25 bg-fuchsia-950/15 p-3 text-[12px] text-fuchsia-100/85 flex items-start gap-2">
                  <UserPlus className="w-4 h-4 shrink-0 mt-0.5 text-fuchsia-300" />
                  <span>Sigues como invitado. Cuando quieras conservar tu cuenta para siempre, añade un correo en <Link href="/seguridad" className="underline underline-offset-2 text-fuchsia-200 hover:text-white">/seguridad</Link> o vuelve a esta guía.</span>
                </div>
              )}
              <AreasExplicadas areas={AREAS} onIr={irA} />
              {/* Cómo se abren y cierran los menús en ESTE dispositivo (2026-09-25). */}
              <ResumenGestos />
              <div className="rounded-xl border border-fuchsia-500/20 bg-fuchsia-950/10 p-3 text-[12px] text-fuchsia-200/80 flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="min-w-0">Puedes volver a esta guía cuando quieras desde <b>/bienvenida</b>. Aurora estará disponible en cualquier sección.</span>
              </div>
            </div>
          )}
          </PasoAnimado>
        </div>{/* fin del bloque de pasos */}
        </div>{/* fin del cuerpo con scroll */}

        {/* ── BANDA INFERIOR · siempre visible, no se va con el scroll ────── */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-white/10 bg-white/[0.02] px-5 py-3 sm:px-7">
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={prev} disabled={step === 0} className="min-h-11 text-xs">
              <ChevronLeft className="mr-1 h-3.5 w-3.5" /> Anterior
            </Button>
            <button onClick={skip} className="min-h-11 whitespace-nowrap rounded-full px-3 text-[12px] text-white/60 transition-colors hover:bg-white/5 hover:text-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300">
              Saltar por ahora
            </button>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {step < STEPS.length - 1 ? (
              <Button
                size="sm"
                onClick={next}
                disabled={busy || !canAdvance}
                className={cn(
                  "min-h-11 gap-1 bg-gradient-to-r text-white shadow-lg transition-shadow hover:shadow-xl",
                  clPaso.degradado,
                )}
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {step === 1 && !profileSaved ? "Crear identidad" : "Continuar"}
                {!busy && <ChevronRight className="h-3.5 w-3.5" />}
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={finish}
                disabled={busy}
                className="min-h-11 gap-1 bg-gradient-to-r from-emerald-600 to-cyan-600 text-white shadow-[0_0_20px_-6px_rgba(16,185,129,0.8)] hover:from-emerald-500 hover:to-cyan-500"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Finalizar
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ChannelBadge({ status, live, pendingLabel }: { status?: ChannelStatus; live: boolean; pendingLabel: string }) {
  if (!status) {
    return <span className="text-[11px] text-white/30">{live ? "Listo para registrar." : `${pendingLabel} de proveedor.`}</span>;
  }
  if (status === "verificado") {
    return <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400"><BadgeCheck className="w-3.5 h-3.5" /> verificado</span>;
  }
  if (status === "registrado") {
    return <span className="inline-flex items-center gap-1 text-[11px] text-cyan-300"><Check className="w-3.5 h-3.5" /> registrado</span>;
  }
  return <span className="inline-flex items-center gap-1 text-[11px] text-amber-300"><CircleDashed className="w-3.5 h-3.5" /> pendiente</span>;
}
