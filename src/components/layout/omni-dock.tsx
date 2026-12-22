"use client";

import React, { Suspense, lazy, useEffect, useMemo, useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { usePerimeter } from "@/context/perimeter-context";
import { useRouter, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
    // ── Iconos de secciones del dock (uno único por concepto) ──
    LayoutDashboard, CircleUser, MessagesSquare, Bell, Users, BookOpen, Library,
    Network, BrainCircuit, Settings, Compass, PenLine, ShieldCheck, LayoutGrid,
    Server, Vote, Lightbulb, Cpu, Brain, ShoppingBag, Award, AppWindow,
    CalendarClock, GitBranch, Sparkles, Zap, Wrench, Plug, Eye, HardDrive, Boxes,
    Camera, Images,
    // ── Controles del propio dock / editor ──
    Plus, Pencil, Check, RotateCcw, X, ArrowLeft, ArrowRight,
    ChevronLeft, ChevronRight, GripVertical,
    // ── Folders expandibles ──
    Folder, FolderOpen, FolderPlus, Trash2, ChevronDown,
} from "lucide-react";

import { useAppearance } from "@/context/appearance-context";
import { useRitoActivo } from "@/lib/ui/rito-activo";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { TrinityFab } from "./trinity-fab";
import { DockDeslizable } from "./dock-deslizable";
import { usePerfilIconos } from "@/lib/dock/iconos/almacen";
import { IconoDeItem } from "./dock/iconos/icono-de-item";
import MontajeIconosDock from "./dock/iconos/montaje-iconos-dock";
import { EtiquetaDeslizante } from "./etiqueta-deslizante";
// Mantener presionado / arrastrar los iconos (Ola 1025U · V1a). El gesto y el orden son
// ligeros y entran con el dock; el MENÚ de opciones (con el catálogo de apps) se carga a demanda.
import { useGestoDock, CARRIL_RAIZ } from "./dock/use-gesto-dock";
import { AvisoDeshacer } from "./dock/aviso-deshacer";
import { construirEntradas, carpetaDe, devolverAlDock, meterEnCarpeta, quitarDelDock, sacarDeCarpeta } from "@/lib/dock/orden-dock";
const MenuDockItem = lazy(() => import("./dock/menu-dock-item"));
import { estiloIcono, REGISTRO_DOCK, type FaseIconoDock } from "./omni-dock-movimiento";
import { leerNivelMovimiento } from "@/lib/movimiento/nivel";
// (NOT1108A) No leídos de Mensajes (neuronas + chats de esta sesión) en su icono del dock.
import { useNoLeidosMensajes } from "@/lib/notifications/no-leidos-mensajes";
import { irOAbrirMetaGenesis } from "@/lib/metagenesis/abrir-ventana";
import { useHistorial } from "@/components/navegacion/historial-context";
import {
    loadFuncionesBasicas, saveFuncionesBasicas, getFuncionesZona, moverFuncion, toggleVisible,
    CATALOGO_FUNCIONES_BASICAS, RUTAS_FUNCIONES, getCatalogoCompleto, iconoParaDock,
    getRutinaGuardada, type RutinaGuardada,
    type AccionBasica, type ConfigFuncionBasica, type ZonaDock,
} from "@/lib/dock/funciones-basicas";
import { repetirRutina } from "@/lib/control-directo/rutinas";
// Funciones rápidas (DCK1220A): glifos sueltos sin círculo, separador y estado honesto de cada una.
import { GrupoFuncionesRapidas, SeparadorDock, useCapturaPortapapeles, useContextoFunciones } from "./dock/funciones-rapidas-dock";
import { deshacerGlobal, rehacerGlobal } from "@/lib/navegacion/deshacer-activo";
import { abrirControlDirecto } from "@/lib/control-directo/control-ui";
const PanelPortapapeles = lazy(() => import("./dock/panel-portapapeles"));
import {
    loadDockConfig,
    saveDockConfig,
    resetDockConfig,
    DOCK_PRESETS,
    loadDockFolders,
    saveDockFolders,
    resetDockFolders,
    loadDockFolderOpenState,
    saveDockFolderOpenState,
    DOCK_ICON_MAP as ICON_MAP,
    DOCK_FALLBACK_ICON as FALLBACK_ICON,
    type DockItemConfig,
    type DockIconKey,
    type DockFolderConfig,
} from "./dock-config";

export function OmniDock() {
    const confirm = useConfirm();
    const { activeEdge, setActiveEdge } = usePerimeter();
    const { config } = useAppearance();
    const router = useRouter();
    const pathname = usePathname();
    const noLeidosMensajes = useNoLeidosMensajes();
    const { irAtras, registrarAccion } = useHistorial();
    const [panelFuncion, setPanelFuncion] = useState<AccionBasica | null>(null);
    useCapturaPortapapeles();

    // ¿La ruta actual corresponde a este item del dock? (resalta la sección abierta)
    const isActivePath = (p: string) => {
        if (!p || p === "#" || p.startsWith("accion:")) return false;
        if (p === "/") return pathname === "/";
        return pathname === p || pathname.startsWith(p + "/");
    };

    // Clic en una app del dock.
    const manejarClicDock = useCallback((path: string) => {
        irOAbrirMetaGenesis(path, router.push);
    }, [router]);

    // Funciones rápidas (DCK1220A). Antes, Atrás llamaba a un historial que no navegaba,
    // Deshacer/Rehacer a una pila que nadie llenaba y Portapapeles a un «TODO»: ninguna
    // hacía nada. Ahora cada una hace lo que dice; si no puede, el botón está desactivado
    // y su título dice por qué (`estadoFuncionBasica`), así que aquí nunca llega en vano.
    const ejecutarFuncion = useCallback((id: AccionBasica) => {
        if (id.startsWith("rutina:")) {
            const nombre = id.slice("rutina:".length);
            const rutina = getRutinaGuardada(nombre);
            if (rutina) {
                void repetirRutina(rutina, { modo: "ensayo" });
                abrirControlDirecto("dock");
            }
            return;
        }
        switch (id) {
            case "atras":
                irAtras();
                return;
            case "adelante":
                router.forward();
                return;
            case "deshacer":
                deshacerGlobal();
                return;
            case "rehacer":
                rehacerGlobal();
                return;
            case "portapapeles":
                setPanelFuncion((p) => (p === "portapapeles" ? null : "portapapeles"));
                return;
            case "editor":
                setEditMode(true);
                return;
            case "control-directo":
                // FOR1221A: la misma sesión que abre el orbe (caja + compañero).
                abrirControlDirecto("dock");
                return;
            case "captura":
            case "buscar":
            case "nota-rapida":
            case "cursor": {
                const ruta = RUTAS_FUNCIONES[id];
                if (ruta) router.push(ruta);
                return;
            }
            default:
                return id as never;
        }
    }, [irAtras, router]);

    const { dockBehavior = "anchor-only", dockDensity = "comfortable" } = config?.trinity || {};
    const compact = dockDensity === "compact";

    let isVisible = false;
    if (dockBehavior === "always-visible") isVisible = true;
    else isVisible = activeEdge === "anchor";
    // En /login y /auth el dock se oculta: no tapa las tarjetas de acceso y
    // ninguna de sus rutas es útil sin sesión (Adenda 63).
    if (pathname === "/login" || pathname?.startsWith("/auth")) isVisible = false;

    const [items, setItems] = useState<DockItemConfig[]>(DOCK_PRESETS);
    const [editMode, setEditMode] = useState(false);
    // Diseño de iconos (Ola 1025U · V1b): la plantilla del perfil; cada item puede traer además el suyo.
    const perfilIconos = usePerfilIconos();

    // ── Funciones básicas del dock (Ola 1217b) ──
    const [funcionesBasicas, setFuncionesBasicas] = useState(() => loadFuncionesBasicas());
    useEffect(() => {
        // (DCK1220A) La misma función para alta y baja: antes cada `removeEventListener`
        // recibía una flecha nueva y los oyentes se quedaban colgados.
        const recargar = () => setFuncionesBasicas(loadFuncionesBasicas());
        recargar();
        window.addEventListener("storage", recargar);
        window.addEventListener("starseed:dock", recargar);
        return () => {
            window.removeEventListener("storage", recargar);
            window.removeEventListener("starseed:dock", recargar);
        };
    }, []);
    const guardarFunciones = useCallback((next: ConfigFuncionBasica[]) => {
        setFuncionesBasicas(next);
        saveFuncionesBasicas(next);
    }, []);
    const contextoFunciones = useContextoFunciones(pathname);

    // ── Folders expandibles del dock ──
    const [folders, setFolders] = useState<DockFolderConfig[]>([]);
    const [folderOpen, setFolderOpen] = useState<Record<string, boolean>>({});

    // Sombras de scroll del dock: indican que hay MÁS opciones al deslizar.
    const stripRef = useRef<HTMLDivElement | null>(null);
    const [shadow, setShadow] = useState<{ l: boolean; r: boolean }>({ l: false, r: false });
    const updateShadows = useCallback(() => {
        const el = stripRef.current;
        if (!el) return;
        const max = el.scrollWidth - el.clientWidth;
        const next = { l: el.scrollLeft > 4, r: el.scrollLeft < max - 4 };
        // Guarda anti-bucle: solo re-renderiza si el valor CAMBIA. El
        // ResizeObserver de abajo mide en cada render; sin esta comparación
        // (medir → setState → render → medir…) se realimentaría solo.
        setShadow((prev) => (prev.l === next.l && prev.r === next.r ? prev : next));
    }, []);

    // Carga inicial + REACTIVIDAD (Adenda 118): recarga el dock cuando llegan
    // cambios sincronizados de otra neurona (starseed:sync:apply), de otra
    // pestaña (storage) o un cambio local del dock (starseed:dock). Sin esto el
    // dock se leía UNA sola vez al montar y "no cambiaba" hasta recargar la
    // página — rompía la regla dorada de descubribilidad (§11).
    //
    // Adenda 149 · tanda 3: se añade `starseed:profile` (cambio de perfil de la
    // cuenta). Cada recarga vuelve a pasar por `loadDockConfig()`, que aplica la
    // garantía de botones predeterminados (`normalizeDockState`), así que este
    // listener es también la vía por la que un cambio de perfil converge.
    useEffect(() => {
        const reload = () => {
            setItems(loadDockConfig());
            setFolders(loadDockFolders());
            setFolderOpen(loadDockFolderOpenState());
        };
        reload();
        window.addEventListener("storage", reload);
        window.addEventListener("starseed:sync:apply", reload);
        window.addEventListener("starseed:dock", reload);
        window.addEventListener("starseed:profile", reload);
        return () => {
            window.removeEventListener("storage", reload);
            window.removeEventListener("starseed:sync:apply", reload);
            window.removeEventListener("starseed:dock", reload);
            window.removeEventListener("starseed:profile", reload);
        };
    }, []);

    // Recalcula las sombras al abrir el dock, cambiar items o redimensionar.
    useEffect(() => {
        if (!isVisible) return;
        const id = window.setTimeout(updateShadows, 60); // tras la animación de entrada
        window.addEventListener("resize", updateShadows);
        return () => { window.clearTimeout(id); window.removeEventListener("resize", updateShadows); };
    }, [isVisible, items, editMode, updateShadows]);

    // El `resize` de window NO se dispara al girar un tablet dentro de una app
    // instalada, ni al abrirse/cerrarse un folder, ni al cambiar la densidad del
    // dock: el carril cambia de tamaño sin que la ventana lo haga. El
    // ResizeObserver sí lo ve, así que las flechas "hay más" nunca mienten.
    useEffect(() => {
        if (!isVisible || typeof ResizeObserver === "undefined") return;
        const el = stripRef.current;
        if (!el) return;
        const ro = new ResizeObserver(() => updateShadows());
        ro.observe(el);
        return () => ro.disconnect();
    }, [isVisible, updateShadows]);

    /* ── Deslizar el carril ────────────────────────────────────────────────
     * Táctil y rueda funcionan solos (overflow-x:auto en .omni-dock-strip).
     * Falta el RATÓN: aquí se añade arrastrar-para-desplazar, que además es lo
     * que espera quien usa un tablet con teclado/trackpad o un portátil.
     * Solo se intercepta `pointerType === "mouse"`: secuestrar el táctil
     * rompería el momentum nativo y el scroll-snap de iOS/Android. */
    const drag = useRef({ active: false, startX: 0, startY: 0, startLeft: 0, moved: false });
    const justDragged = useRef(false);

    const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        justDragged.current = false; // limpia un arrastre anterior que no acabó en click
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        const el = stripRef.current;
        if (!el || el.scrollWidth <= el.clientWidth) return; // si cabe todo, no hay nada que arrastrar
        drag.current = { active: true, startX: e.clientX, startY: e.clientY, startLeft: el.scrollLeft, moved: false };
    }, []);

    const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        const el = stripRef.current;
        const d = drag.current;
        if (!d.active || !el) return;
        const dx = e.clientX - d.startX;
        if (!d.moved) {
            if (Math.abs(dx) <= 4) return; // umbral: por debajo sigue siendo un click
            // Un arrastre VERTICAL es del dock (bajar para cerrarlo), no del carril.
            if (Math.abs(e.clientY - d.startY) > Math.abs(dx)) { drag.current.active = false; return; }
            d.moved = true;
            el.classList.add("omni-dock-strip--dragging");
            // Capturamos el puntero: el arrastre continúa aunque el cursor salga del carril.
            try { el.setPointerCapture(e.pointerId); } catch { /* navegador sin capture: degrada bien */ }
        }
        el.scrollLeft = d.startLeft - dx;
        updateShadows();
    }, [updateShadows]);

    const endDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        const el = stripRef.current;
        const d = drag.current;
        if (!d.active || !el) return;
        try { el.releasePointerCapture(e.pointerId); } catch { /* noop */ }
        el.classList.remove("omni-dock-strip--dragging");
        // Si hubo arrastre REAL, el click que el navegador emite al soltar se
        // descarta (si no, soltar encima de un icono navegaría sin querer).
        justDragged.current = d.moved;
        drag.current = { active: false, startX: 0, startY: 0, startLeft: 0, moved: false };
    }, []);

    const onClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        if (!justDragged.current) return;
        justDragged.current = false;
        e.stopPropagation();
        e.preventDefault();
    }, []);

    /** Salta ~una pantalla de items (flechas «hay más»). */
    const scrollByPage = useCallback((dir: -1 | 1) => {
        const el = stripRef.current;
        if (!el) return;
        el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.8), behavior: "smooth" });
    }, []);

    const persist = (next: DockItemConfig[]) => {
        setItems(next);
        saveDockConfig(next);
    };

    const toggleEnabled = (id: string) => {
        persist(items.map((it) => (it.id === id ? { ...it, enabled: !it.enabled } : it)));
    };

    const move = (id: string, direction: -1 | 1) => {
        const idx = items.findIndex((it) => it.id === id);
        if (idx < 0) return;
        const newIdx = idx + direction;
        if (newIdx < 0 || newIdx >= items.length) return;
        const next = [...items];
        const [el] = next.splice(idx, 1);
        next.splice(newIdx, 0, el);
        persist(next);
    };

    // Reordenamiento por arrastre (drag & pointer) en el editor: mueve
    // `sourceId` a la posición de `targetId`. Complementa (no sustituye) los
    // botones ←→, que siguen siendo la vía accesible por teclado.
    const reorder = (sourceId: string, targetId: string) => {
        if (sourceId === targetId) return;
        const from = items.findIndex((it) => it.id === sourceId);
        const to = items.findIndex((it) => it.id === targetId);
        if (from < 0 || to < 0) return;
        const next = [...items];
        const [el] = next.splice(from, 1);
        next.splice(to, 0, el);
        persist(next);
    };

    const reset = async () => {
        if (await confirm({ title: "Restablecer dock", description: "¿Restablecer el dock a su configuración por defecto?", destructive: true })) {
            resetDockConfig();
            setItems(DOCK_PRESETS);
            resetDockFolders();
            setFolders([]);
            saveDockFolderOpenState({});
            setFolderOpen({});
        }
    };

    // ── Persistencia de folders ──
    const persistFolders = (next: DockFolderConfig[]) => {
        setFolders(next);
        saveDockFolders(next);
    };

    // Abre/cierra un folder (estado persistido aparte de su definición).
    const toggleFolderOpen = (id: string) => {
        setFolderOpen((prev) => {
            const next = { ...prev, [id]: !prev[id] };
            saveDockFolderOpenState(next);
            return next;
        });
    };

    const addFolder = () => {
        const id = `folder-${Date.now().toString(36)}`;
        const next: DockFolderConfig = {
            id,
            label: 'Nuevo folder',
            iconKey: 'LayoutGrid',
            color: 'neutral',
            itemIds: [],
            enabled: true,
        };
        persistFolders([...folders, next]);
    };

    const renameFolder = (id: string, label: string) => {
        persistFolders(folders.map((f) => (f.id === id ? { ...f, label } : f)));
    };

    const removeFolder = (id: string) => {
        persistFolders(folders.filter((f) => f.id !== id));
        setFolderOpen((prev) => {
            const next = { ...prev };
            delete next[id];
            saveDockFolderOpenState(next);
            return next;
        });
    };

    // Añade/quita un item de un folder (un item solo puede estar en un folder).
    const toggleItemInFolder = (folderId: string, itemId: string) => {
        persistFolders(
            folders.map((f) => {
                if (f.id === folderId) {
                    const has = f.itemIds.includes(itemId);
                    return { ...f, itemIds: has ? f.itemIds.filter((x) => x !== itemId) : [...f.itemIds, itemId] };
                }
                // Garantiza exclusividad: el item sale de cualquier otro folder.
                return f.itemIds.includes(itemId) ? { ...f, itemIds: f.itemIds.filter((x) => x !== itemId) } : f;
            })
        );
    };

    // Estructura de render del strip: cada entrada es un item suelto o un folder (regla
    // pura y probada en `@/lib/dock/orden-dock`: los sueltos mantienen el orden de `items`;
    // un folder se coloca donde está su primer item y los apagados no se pintan).
    const baseEntries = useMemo(() => construirEntradas(items, folders), [items, folders]);
    const carpetasActivas = useMemo(() => folders.filter((f) => f.enabled), [folders]);

    // Funciones básicas visibles por zona (Ola 1217b)
    const funcionesIzquierda = useMemo(() => getFuncionesZona(funcionesBasicas, "izquierda"), [funcionesBasicas]);
    const funcionesCentro = useMemo(() => getFuncionesZona(funcionesBasicas, "centro"), [funcionesBasicas]);
    const funcionesDerecha = useMemo(() => getFuncionesZona(funcionesBasicas, "derecha"), [funcionesBasicas]);

    // Las funciones rápidas ya no se mezclan con las apps (DCK1220A): se pintan como su propio
    // grupo de glifos, separado por una línea; la izquierda y el centro van antes de las apps
    // y la derecha después. Así tampoco entran en el gesto de levantar/arrastrar de las apps.
    const funcionesAntes = useMemo(() => [...funcionesIzquierda, ...funcionesCentro], [funcionesIzquierda, funcionesCentro]);
    const dockEntries = baseEntries;

    // ── Mantener presionado: menú de opciones · arrastrar para reordenar (Ola 1025U · V1a) ──
    const gesto = useGestoDock({
        stripRef,
        items,
        folders,
        guardarItems: persist,
        guardarCarpetas: persistFolders,
        habilitado: isVisible,
        alDesplazarCarril: updateShadows,
    });
    // Quitar del dock con deshacer: el icono solo se apaga (no se borra) y vuelve a su sitio.
    const [quitado, setQuitado] = useState<{ id: string; label: string; n: number } | null>(null);
    const itemsRef = useRef(items);
    itemsRef.current = items;
    const quitarDeDock = useCallback((id: string) => {
        const it = items.find((x) => x.id === id);
        if (!it) return;
        persist(quitarDelDock(items, id));
        const n = Date.now();
        setQuitado({ id, label: it.label, n });
        // (DCK1220A) También se deshace con el botón Deshacer del dock (historial del OS).
        registrarAccion({
            tipo: "accion",
            etiqueta: `Quitar «${it.label}» del dock`,
            datos: { id, n },
            deshacer: () => { persist(devolverAlDock(itemsRef.current, id)); setQuitado(null); },
            rehacer: () => persist(quitarDelDock(itemsRef.current, id)),
        } as Parameters<typeof registrarAccion>[0]);
    }, [items, registrarAccion]); // eslint-disable-line react-hooks/exhaustive-deps
    const deshacerQuitar = useCallback(() => {
        if (!quitado) return;
        persist(devolverAlDock(items, quitado.id));
        setQuitado(null);
    }, [items, quitado]); // eslint-disable-line react-hooks/exhaustive-deps

    // El carril: el gesto de cada icono convive con el desplazamiento con ratón y con bajar el dock.
    const manejadoresCarril = gesto.manejadoresCarril;
    const onPointerDownCarril = (e: React.PointerEvent<HTMLDivElement>) => {
        manejadoresCarril.onPointerDown(e);
        onPointerDown(e);
    };
    const onPointerMoveCarril = (e: React.PointerEvent<HTMLDivElement>) => {
        const f = manejadoresCarril.onPointerMove(e);
        if (f === "activa" || f === "arrastrando") {
            drag.current.active = false; // con el icono levantado, el carril no se desplaza
            return;
        }
        onPointerMove(e);
        if (drag.current.moved) gesto.cancelarPulsacion(); // el ratón ya está desplazando el carril
    };
    const onPointerUpCarril = (e: React.PointerEvent<HTMLDivElement>) => {
        manejadoresCarril.onPointerUp(e);
        endDrag(e);
    };
    const onPointerCancelCarril = (e: React.PointerEvent<HTMLDivElement>) => {
        manejadoresCarril.onPointerCancel(e);
        endDrag(e);
    };
    const onClickCaptureCarril = (e: React.MouseEvent<HTMLDivElement>) => {
        manejadoresCarril.onClickCapture(e);
        if (e.isPropagationStopped()) return;
        onClickCapture(e);
    };
    const menuItem = gesto.menu ? items.find((x) => x.id === gesto.menu!.itemId) : undefined;
    // El aviso de deshacer vive con el dock abierto: al cerrarlo ya no hay desde dónde pulsarlo.
    useEffect(() => { if (!isVisible) setQuitado(null); }, [isVisible]);

    // (Ola 227) Rito de verdad en primer plano: el dock NO puede salir
    // (ni siquiera el FAB Trinity; él también se auto-oculta por su cuenta).
    const rito = useRitoActivo();
    if (rito) return null;

    return (
        <>
        {/* Trinity Móvil · Bloque 2 — FAB de acceso a los 4 menús cardinales.
            Se monta aquí (mismo árbol que el dock, layout raíz) para existir en
            todas las páginas. Él mismo decide si renderizarse (auto/on/off). */}
        <TrinityFab />
        {/* Editor de un icono y galería de plantillas (se abren con los eventos del menú del dock; todo a demanda). */}
        <MontajeIconosDock />
        {/* (DCK1220B) El editor del dock es una ventana sobre todo lo demás: cabe siempre en la
            pantalla (su cabecera con «Cerrar» no se sale por arriba), se desplaza por dentro y se
            cierra al tocar fuera o con Escape. */}
        {isVisible && editMode && (
            <VentanaEditorDock alCerrar={() => setEditMode(false)}>
                <DockEditor
                    items={items}
                    folders={folders}
                    onToggle={toggleEnabled}
                    onMove={move}
                    onReorder={reorder}
                    onReset={reset}
                    onClose={() => setEditMode(false)}
                    onAddFolder={addFolder}
                    onRenameFolder={renameFolder}
                    onRemoveFolder={removeFolder}
                    onToggleItemInFolder={toggleItemInFolder}
                    funciones={funcionesBasicas}
                    onCambiarFunciones={guardarFunciones}
                />
            </VentanaEditorDock>
        )}
        <AnimatePresence>
            {isVisible && (
                // (2026-09-25) Sube siguiendo al dedo desde el borde inferior y baja
                // arrastrándolo o con Escape: el mismo motor que las cortinas Trinity.
                <DockDeslizable
                    key="omnidock"
                    gestos={dockBehavior !== "always-visible"}
                    onCerrar={() => setActiveEdge(null)}
                    className="fixed bottom-0 left-0 right-0 z-[70] flex flex-col items-center pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-8 pointer-events-none data-omnidock-root"
                >
                    {panelFuncion === "portapapeles" && (
                        <div className="pointer-events-auto mb-3 px-4">
                            <Suspense fallback={null}>
                                <PanelPortapapeles alCerrar={() => setPanelFuncion(null)} />
                            </Suspense>
                        </div>
                    )}

                    {/*
                        Píldora del dock: el borde/cristal queda intacto; dentro, un carril
                        (.omni-dock-strip, ver globals.css) con scroll-x REAL + scroll-snap en
                        TODOS los anchos — móvil, tablet y escritorio. Con 22 items por defecto
                        el contenido no cabe en ninguna pantalla realista, así que el carril
                        siempre tiene que poder deslizarse: táctil, rueda, arrastre con ratón y
                        las flechas laterales. En <lg los items van compactos (48px, ≥44px
                        táctil); en ≥lg, diseño original.
                    */}
                    {/* Tirador: invita a bajar el dock arrastrando (o a tocarlo para cerrarlo). */}
                    {dockBehavior !== "always-visible" && (
                        <button
                            type="button"
                            tabIndex={-1}
                            aria-hidden="true"
                            data-agarre-panel=""
                            data-tirador-cortina="anchor"
                            onClick={() => setActiveEdge(null)}
                            className="pointer-events-auto mb-1 grid h-6 w-28 cursor-grab touch-none place-items-center active:cursor-grabbing"
                        >
                            <span className="block h-[5px] w-12 rounded-full bg-gradient-to-r from-rose-500/70 via-red-400/90 to-rose-500/70 opacity-60 shadow-[0_0_10px_rgba(220,20,60,0.55)] transition-opacity duration-200 hover:opacity-100" />
                        </button>
                    )}
                    {quitado && (
                        <AvisoDeshacer
                            clave={`${quitado.id}:${quitado.n}`}
                            texto={`«${quitado.label}» ya no está en tu dock`}
                            alDeshacer={deshacerQuitar}
                            alCerrar={() => setQuitado(null)}
                        />
                    )}
                    <div data-agarre-panel="" data-ss-coreo="dock" className={cn(
                        "omni-dock-pill glass-depth glass-edge glass-sheen-slow pointer-events-auto",
                        "bg-card/40 dark:bg-black/40 backdrop-blur-3xl border border-foreground/10",
                        // En móvil un radio moderado (los extremos redondeados de
                        // `rounded-full` empujaban el primer/último botón fuera del marco);
                        // en ≥sm vuelve al pill completo. Más margen lateral en móvil.
                        "rounded-3xl sm:rounded-[--radius-full]",
                        "shadow-[0_10px_40px_rgba(0,0,0,0.2)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.5)]",
                        "mb-2 sm:mb-4 max-w-[calc(100vw-16px)] sm:max-w-[calc(100vw-8px)] lg:max-w-[96vw] relative",
                        // Densidad (Ajustes → Trinity → Tamaño del dock): compacto reduce el
                        // padding también en desktop; cómodo mantiene el tamaño histórico.
                        compact ? "p-1.5 lg:p-2.5" : "p-2 lg:p-5",
                    )}>
                        {/* Sombras de scroll: aparecen del lado donde hay más opciones */}
                        <div
                            aria-hidden
                            className={cn(
                                "pointer-events-none absolute inset-y-2 left-0 w-10 rounded-l-[--radius-full] z-10 transition-opacity duration-300",
                                "bg-gradient-to-r from-black/45 to-transparent",
                                shadow.l ? "opacity-100" : "opacity-0"
                            )}
                        />
                        <div
                            aria-hidden
                            className={cn(
                                "pointer-events-none absolute inset-y-2 right-0 w-10 rounded-r-[--radius-full] z-10 transition-opacity duration-300",
                                "bg-gradient-to-l from-black/45 to-transparent",
                                shadow.r ? "opacity-100" : "opacity-0"
                            )}
                        />
                        {/* Flechas «hay más»: ahora son BOTONES REALES (antes solo
                            adorno con pointer-events-none). Con ratón o dedo, un
                            toque salta una pantalla de items — otra vía más para
                            que nada quede inalcanzable. */}
                        {shadow.r && (
                            <button
                                type="button"
                                onClick={() => scrollByPage(1)}
                                aria-label="Ver más accesos a la derecha"
                                title="Ver más accesos"
                                className="pointer-events-auto absolute right-1.5 top-1/2 -translate-y-1/2 z-20 grid size-6 place-items-center rounded-full text-foreground/50 transition-colors duration-200 hover:bg-foreground/10 hover:text-foreground cursor-pointer"
                            >
                                <ChevronRight className="w-4 h-4 animate-pulse" />
                            </button>
                        )}
                        {shadow.l && (
                            <button
                                type="button"
                                onClick={() => scrollByPage(-1)}
                                aria-label="Ver más accesos a la izquierda"
                                title="Ver más accesos"
                                className="pointer-events-auto absolute left-1.5 top-1/2 -translate-y-1/2 z-20 grid size-6 place-items-center rounded-full text-foreground/50 transition-colors duration-200 hover:bg-foreground/10 hover:text-foreground cursor-pointer"
                            >
                                <ChevronLeft className="w-4 h-4 animate-pulse" />
                            </button>
                        )}
                        <div
                            ref={stripRef}
                            onScroll={updateShadows}
                            onPointerDown={onPointerDownCarril}
                            onPointerMove={onPointerMoveCarril}
                            onPointerUp={onPointerUpCarril}
                            onPointerCancel={onPointerCancelCarril}
                            onClickCapture={onClickCaptureCarril}
                            onKeyDown={manejadoresCarril.onKeyDown}
                            onContextMenu={manejadoresCarril.onContextMenu}
                            onBlur={manejadoresCarril.onBlur}
                            role="group"
                            aria-label="Accesos del dock (desliza para ver más)"
                            // Carril deslizable en TODOS los anchos (móvil, tablet y
                            // escritorio): ver .omni-dock-strip en globals.css, donde
                            // está explicada la causa raíz del bug de tablet (la vieja
                            // regla `overflow: visible` en ≥1024px anulaba el scroll y
                            // dejaba los items de más fuera de la pantalla). Nunca más
                            // ancho que el viewport (max-w + box-border) y con padding
                            // consciente de las safe-areas laterales (notch).
                            className={cn(
                                // touch-pan-x: el dedo desliza el carril en horizontal; el
                                // movimiento vertical es del dock (bajarlo para cerrarlo).
                                "omni-dock-strip flex items-start overflow-x-auto max-w-full box-border touch-pan-x",
                                // Padding lateral mayor en móvil + scroll-padding para que el
                                // primer/último botón queden DENTRO del marco redondeado y el
                                // snap los alinee sin que se salgan por los lados.
                                "pl-[max(0.6rem,env(safe-area-inset-left))] pr-[max(0.6rem,env(safe-area-inset-right))] scroll-px-2 sm:pl-[max(0.25rem,env(safe-area-inset-left))] sm:pr-[max(0.25rem,env(safe-area-inset-right))]",
                                compact ? "gap-1 lg:gap-2" : "gap-1.5 lg:gap-4",
                            )}
                        >
                            {funcionesAntes.length > 0 && (
                                <>
                                    <GrupoFuncionesRapidas
                                        funciones={funcionesAntes}
                                        contexto={contextoFunciones}
                                        alPulsar={ejecutarFuncion}
                                        compact={compact}
                                        activa={panelFuncion}
                                    />
                                    <SeparadorDock compact={compact} />
                                </>
                            )}
                            {dockEntries.map((entry) => {
                                const iconSizeCls = compact ? "w-4 h-4 lg:w-5 lg:h-5" : "w-5 h-5 lg:w-7 lg:h-7";
                                // Props de cada celda para el gesto de mantener/arrastrar (data-dock-* + estado visual).
                                const celdaProps = (clave: string, carril: string, extra?: { carpeta?: string }) => ({
                                    celda: clave,
                                    carril,
                                    carpetaId: extra?.carpeta,
                                    pulsable: !extra?.carpeta,
                                    levantado: gesto.levantado === clave,
                                    arrastrando: gesto.arrastre?.id === clave && gesto.arrastre.carril === carril,
                                    desplazamiento: gesto.desplazamientoDe(clave, carril),
                                });
                                if (entry.tipo === 'item') {
                                    const item = entry.item;
                                    const Icon = ICON_MAP[item.iconKey] ?? FALLBACK_ICON;
                                    return (
                                        <DockItem
                                            key={item.id}
                                            guia={`dock-${item.id}`}
                                            icon={<IconoDeItem id={item.id} iconKey={item.iconKey} diseno={item.diseno} Icono={Icon} perfil={perfilIconos} className={iconSizeCls} />}
                                            label={item.label}
                                            color={item.color}
                                            active={isActivePath(item.path)}
                                            compact={compact}
                                            badge={item.id === "messages" && noLeidosMensajes > 0 ? Math.min(noLeidosMensajes, 99) : undefined}
                                            onClick={() => manejarClicDock(item.path)}
                                            {...celdaProps(item.id, CARRIL_RAIZ)}
                                        />
                                    );
                                }
                                // Folder expandible: el tile lo abre/cierra; al estar
                                // abierta, sus hijos aparecen en línea a continuación.
                                const f = entry.carpeta;
                                const isOpen = !!folderOpen[f.id];
                                const FolderIcon = isOpen ? FolderOpen : (ICON_MAP[f.iconKey] ?? Folder);
                                const anyChildActive = entry.hijos.some((c) => isActivePath(c.path));
                                return (
                                    <React.Fragment key={f.id}>
                                        <DockItem
                                            icon={<IconoDeItem id={f.id} iconKey={f.iconKey} Icono={FolderIcon} perfil={perfilIconos} className={iconSizeCls} />}
                                            label={f.label}
                                            color={f.color}
                                            active={anyChildActive}
                                            compact={compact}
                                            badge={isOpen ? undefined : entry.hijos.length || undefined}
                                            indicator={
                                                <ChevronDown
                                                    className={cn(
                                                        "w-3 h-3 transition-transform duration-300",
                                                        isOpen ? "rotate-180" : "rotate-0"
                                                    )}
                                                />
                                            }
                                            onClick={() => toggleFolderOpen(f.id)}
                                            objetivoCarpeta={gesto.arrastre?.carpeta === f.id}
                                            {...celdaProps(`carpeta:${f.id}`, CARRIL_RAIZ, { carpeta: f.id })}
                                        />
                                        <AnimatePresence initial={false}>
                                            {isOpen && entry.hijos.length > 0 && (
                                                <motion.div
                                                    key={`${f.id}-children`}
                                                    initial={{ opacity: 0, width: 0 }}
                                                    animate={{ opacity: 1, width: "auto" }}
                                                    exit={{ opacity: 0, width: 0 }}
                                                    transition={{ type: "spring", stiffness: 320, damping: 32 }}
                                                    className={cn(
                                                        "flex items-start overflow-hidden rounded-2xl bg-foreground/[0.04] ring-1 ring-inset ring-foreground/10",
                                                        compact ? "gap-1 lg:gap-2 px-1 lg:px-1.5" : "gap-1.5 lg:gap-4 px-1.5 lg:px-2",
                                                    )}
                                                >
                                                    {entry.hijos.map((child) => {
                                                        const CIcon = ICON_MAP[child.iconKey] ?? FALLBACK_ICON;
                                                        return (
                                                            <DockItem
                                                                key={child.id}
                                                                icon={<IconoDeItem id={child.id} iconKey={child.iconKey} diseno={child.diseno} Icono={CIcon} perfil={perfilIconos} className={iconSizeCls} />}
                                                                label={child.label}
                                                                color={child.color}
                                                                active={isActivePath(child.path)}
                                                                compact={compact}
                                                                 onClick={() => manejarClicDock(child.path)}
                                                                {...celdaProps(child.id, f.id)}
                                                            />
                                                        );
                                                    })}
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </React.Fragment>
                                );
                            })}

                            {funcionesDerecha.length > 0 && (
                                <>
                                    <SeparadorDock compact={compact} />
                                    <GrupoFuncionesRapidas
                                        funciones={funcionesDerecha}
                                        contexto={contextoFunciones}
                                        alPulsar={ejecutarFuncion}
                                        compact={compact}
                                        activa={panelFuncion}
                                    />
                                </>
                            )}

                            <div className={cn(
                                "w-px bg-foreground/10 self-center rounded-full shrink-0",
                                compact ? "h-8 lg:h-11 mx-0.5 lg:mx-1.5" : "h-10 lg:h-14 mx-1 lg:mx-2",
                            )} aria-hidden />

                            <DockItem
                                icon={<Pencil className={compact ? "w-4 h-4 lg:w-5 lg:h-5" : "w-5 h-5 lg:w-7 lg:h-7"} />}
                                label={editMode ? "Cerrar editor" : "Personalizar dock"}
                                color="neutral"
                                compact={compact}
                                onClick={() => setEditMode((v) => !v)}
                            />
                        </div>
                    </div>
                </DockDeslizable>
            )}
        </AnimatePresence>
        {isVisible && (
            // Anuncios del gesto para lectores de pantalla («levantado», «posición 3 de 20»…).
            <div className="sr-only" role="status" aria-live="polite" data-dock-anuncio="">{gesto.anuncio}</div>
        )}
        {isVisible && gesto.menu && menuItem && (
            <Suspense fallback={null}>
                <MenuDockItem
                    item={menuItem}
                    ancla={gesto.menu.ancla}
                    carpeta={carpetaDe(folders, menuItem.id)}
                    carpetas={carpetasActivas}
                    pathname={pathname ?? "/"}
                    navegar={(ruta) => irOAbrirMetaGenesis(ruta, router.push)}
                    alCerrar={gesto.cerrarMenu}
                    alQuitar={() => quitarDeDock(menuItem.id)}
                    alMover={() => gesto.iniciarMovimientoTeclado(menuItem.id)}
                    alMeterEnCarpeta={(carpetaId) => persistFolders(meterEnCarpeta(folders, carpetaId, menuItem.id))}
                    alSacarDeCarpeta={() => persistFolders(sacarDeCarpeta(folders, menuItem.id))}
                />
            </Suspense>
        )}
        </>
    );
}

type DockColor = "neutral" | "cyan" | "crimson" | "amber" | "emerald" | "purple";

const DOCK_PALETTE: Record<DockColor, { text: string; ring: string; glow: string; bg: string; activeBg: string }> = {
    neutral: { text: "text-foreground/80", ring: "ring-foreground/40", glow: "shadow-[0_0_18px_rgba(255,255,255,0.18)]", bg: "from-foreground/10 to-foreground/[0.02]", activeBg: "from-foreground/20 to-foreground/5" },
    cyan: { text: "text-cyan-300", ring: "ring-cyan-400/70", glow: "shadow-[0_0_18px_rgba(34,211,238,0.45)]", bg: "from-cyan-500/15 to-cyan-500/0", activeBg: "from-cyan-500/30 to-cyan-500/5" },
    crimson: { text: "text-red-300", ring: "ring-red-400/70", glow: "shadow-[0_0_18px_rgba(248,113,113,0.45)]", bg: "from-red-500/15 to-red-500/0", activeBg: "from-red-500/30 to-red-500/5" },
    amber: { text: "text-amber-300", ring: "ring-amber-400/70", glow: "shadow-[0_0_18px_rgba(251,191,36,0.45)]", bg: "from-amber-500/15 to-amber-500/0", activeBg: "from-amber-500/30 to-amber-500/5" },
    emerald: { text: "text-emerald-300", ring: "ring-emerald-400/70", glow: "shadow-[0_0_18px_rgba(52,211,153,0.45)]", bg: "from-emerald-500/15 to-emerald-500/0", activeBg: "from-emerald-500/30 to-emerald-500/5" },
    purple: { text: "text-purple-300", ring: "ring-purple-400/70", glow: "shadow-[0_0_18px_rgba(168,85,247,0.45)]", bg: "from-purple-500/15 to-purple-500/0", activeBg: "from-purple-500/30 to-purple-500/5" },
};

function DockItem({
    icon, label, onClick, color = "neutral", active = false, badge, indicator, compact = false, guia,
    celda, carril, carpetaId, pulsable = true, levantado = false, arrastrando = false, desplazamiento, objetivoCarpeta = false,
}: {
    icon: React.ReactNode;
    label: string;
    /** Ancla para la guía de StarSeed (`[data-guide="dock-<id>"]`): el foco del recorrido ilumina este icono. */
    guia?: string;
    onClick: () => void;
    color?: DockColor;
    active?: boolean;
    /** Contador opcional (p.ej. nº de accesos dentro de un folder cerrado). */
    badge?: number;
    /** Indicador opcional bajo el icono (p.ej. chevron de folder). */
    indicator?: React.ReactNode;
    /** Densidad compacta (Ajustes → Trinity → Tamaño del dock). */
    compact?: boolean;
    /** Clave de la celda para el gesto de mantener/arrastrar (`data-dock-celda`). Sin ella, el botón no participa. */
    celda?: string;
    /** Carril al que pertenece: `raiz` o el id de la carpeta que lo contiene (`data-dock-carril`). */
    carril?: string;
    /** Si la celda es el tile de una carpeta: su id (`data-dock-carpeta`). */
    carpetaId?: string;
    /** false = se puede soltar encima (carpeta) pero no se levanta ni abre menú propio. */
    pulsable?: boolean;
    /** Mantenido el tiempo suficiente: «levantado», a la espera de soltar (menú) o arrastrar. */
    levantado?: boolean;
    /** Es el icono que se está arrastrando (su `transform` lo mueve el gesto, no React). */
    arrastrando?: boolean;
    /** Si otro icono se arrastra: cuánto se aparta esta celda para dejar el hueco (px). */
    desplazamiento?: number;
    /** Hay un icono encima de esta carpeta: soltar lo mete dentro. */
    objetivoCarpeta?: boolean;
}) {
    const p = DOCK_PALETTE[color];
    // (Adenda 190) Forma de los iconos: REDONDOS por defecto (el diseño
    // clásico); "square" (cuadrado redondeado) es opción de tema por perfil.
    const { config: cfgForma } = useAppearance();
    const redondo = ((cfgForma?.trinity as { dockIconShape?: string } | undefined)?.dockIconShape ?? "round") !== "square";
    // Movimiento del icono (Ola 1024D): hover, pulsación y lanzamiento con los tokens
    // del ADN StarSeed. En reposo SIN estilo: mandan las clases Tailwind de siempre.
    const [fase, setFase] = useState<FaseIconoDock>("reposo");
    const pingLanzamiento = useRef<ReturnType<typeof setTimeout> | null>(null);
    // El gesto propio (levantar/arrastrar) tiene su estilo: la fase queda en reposo.
    useEffect(() => { if (levantado || arrastrando) setFase("reposo"); }, [levantado, arrastrando]);
    const lanzar = () => {
        if (pingLanzamiento.current) clearTimeout(pingLanzamiento.current);
        setFase("lanzando");
        pingLanzamiento.current = setTimeout(() => setFase("reposo"), 170);
    };
    const estiloFase = fase === "reposo"
        ? undefined
        : estiloIcono(fase, { registro: REGISTRO_DOCK, reducido: leerNivelMovimiento() === "minimo" });

    return (
        <div
            data-dock-celda={celda}
            data-dock-carril={celda ? (carril ?? "raiz") : undefined}
            data-dock-carpeta={carpetaId}
            data-dock-pulsable={celda ? (pulsable ? "1" : "0") : undefined}
            // Hueco que se abre para el icono arrastrado: SOLO transform (la animación la pone la clase).
            style={desplazamiento !== undefined ? { transform: `translate3d(${desplazamiento}px,0,0)` } : undefined}
            className={cn(
                "group relative flex shrink-0 snap-center flex-col items-center gap-1",
                // <640px: celda algo más ancha en las DOS densidades para que la
                // etiqueta de una línea respire sin solaparse con el vecino; en
                // ≥640px no cambia nada (tablet/escritorio, ancho de siempre).
                compact ? "w-[46px] lg:w-[60px] max-sm:w-16" : "w-[58px] lg:w-[78px] max-sm:w-16",
                // Con el gesto de mantener/arrastrar: sin selección de texto ni el menú del sistema al mantener.
                celda && "select-none [-webkit-touch-callout:none]",
                desplazamiento !== undefined && "transition-transform duration-200 ease-out motion-reduce:transition-none",
                arrastrando && "relative z-30 drop-shadow-[0_10px_18px_rgba(0,0,0,0.45)]",
            )}
        >
            <button
                onClick={() => { lanzar(); onClick(); }}
                aria-current={active ? "page" : undefined}
                title={label}
                data-guide={guia}
                data-ss-coreo={active ? "activo" : undefined}
                style={estiloFase}
                onPointerEnter={() => setFase("hover")}
                onPointerLeave={() => setFase("reposo")}
                onPointerDown={() => setFase("pulsado")}
                className={cn(
                    // Contenedor de icono "cristal" unificado (misma familia que
                    // biblioteca/hub vía .ss-icon-3d--sheen: barrido especular al
                    // hover/focus, 260ms, respeta prefers-reduced-motion y data-perf=eco).
                    "relative flex items-center justify-center cursor-pointer ss-icon-3d--sheen",
                    // (Adenda 191) !important: una regla CSS global fijaba 8px y
                    // pisaba el radio — por eso el dock se veía "cuadrado" aunque
                    // la preferencia dijera redondo. El diseño clásico circular
                    // vuelve a mandar; "square" queda como variante de tema.
                    redondo ? "!rounded-full" : "!rounded-2xl",
                    // <640px: el compacto (36px) queda por debajo del objetivo
                    // táctil mínimo (44px); se sube solo ahí. El cómodo (48px) ya
                    // cumplía y no cambia. Tablet/escritorio (≥640px) intactos.
                    compact ? "w-9 h-9 lg:w-12 lg:h-12 max-sm:w-11 max-sm:h-11" : "w-12 h-12 lg:w-16 lg:h-16",
                    // Transiciones 150–300ms (guía de diseño): micro-interacción viva.
                    "transition-[transform,box-shadow,background-color,border-color] duration-200 ease-out",
                    "active:scale-95 [@media(hover:hover)]:group-hover:scale-105 [@media(hover:hover)]:group-hover:-translate-y-0.5",
                    // Foco accesible por teclado.
                    "outline-none focus-visible:ring-2 focus-visible:ring-offset-0 focus-visible:ring-white/60",
                    "bg-gradient-to-br ring-1 ring-inset",
                    p.text,
                    // Mantenido (a la espera de soltar o arrastrar) o carpeta que va a recibir un icono.
                    (levantado || objetivoCarpeta) && cn("ring-2 scale-110", p.ring, p.glow),
                    active
                        ? cn(p.activeBg, "ring-2", p.ring, p.glow, "scale-105")
                        // Hover más claro: sube el brillo del acento y el anillo.
                        : cn(p.bg, "ring-white/10 [@media(hover:hover)]:group-hover:ring-white/30 [@media(hover:hover)]:group-hover:shadow-[0_6px_20px_rgba(0,0,0,0.35)]"),
                )}
            >
                {/* Brillo de cristal sutil que aparece al pasar el cursor (Liquid Glass). */}
                <span
                    aria-hidden
                    className={cn(
                        "pointer-events-none absolute inset-0 bg-gradient-to-t from-transparent via-white/0 to-white/10 opacity-0 transition-opacity duration-200 [@media(hover:hover)]:group-hover:opacity-100",
                        redondo ? "!rounded-full" : "!rounded-2xl",
                    )}
                />
                {icon}
                {active && (indicator ? (
                    <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-current shadow-[0_0_8px_currentColor]" aria-hidden />
                ) : (
                    // Punto de «estás aquí» COMPARTIDO entre iconos (layoutId): al cambiar
                    // de sección se desliza con un resorte hasta el icono nuevo en vez de
                    // apagarse y encenderse. Con menos movimiento, MotionConfig lo coloca sin animar.
                    <motion.span
                        layoutId="ss-dock-aqui"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-current shadow-[0_0_8px_currentColor]"
                        aria-hidden
                    />
                ))}
                {typeof badge === "number" && badge > 0 && (
                    <span
                        aria-hidden
                        className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 grid place-items-center rounded-full bg-foreground/85 text-background text-[9px] font-bold tabular-nums shadow"
                    >
                        {badge}
                    </span>
                )}
                {indicator && (
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 text-current/70" aria-hidden>
                        {indicator}
                    </span>
                )}
            </button>
            {!compact && (
                // UNA línea con «…» en reposo; si desborda, al pasar el cursor
                // (o enfocar el botón con teclado) se desliza para mostrar el
                // resto. Con una sola línea todas las celdas miden lo mismo y
                // los iconos quedan alineados también bajo 640 px.
                <EtiquetaDeslizante
                    texto={label}
                    activo={active}
                    className={cn(
                        "max-w-[58px] lg:max-w-[78px] max-sm:max-w-full text-center text-[9px] lg:text-[11px] max-sm:text-[10px] leading-tight transition-colors",
                        active ? cn(p.text, "font-semibold") : "text-foreground/55 group-hover:text-foreground/85",
                    )}
                />
            )}
        </div>
    );
}

/** (DCK1220B) Ventana del editor del dock: fondo que cierra al tocarlo, Escape y alto acotado a la pantalla. */
function VentanaEditorDock({ alCerrar, children }: { alCerrar: () => void; children: React.ReactNode }) {
    useEffect(() => {
        const alTeclear = (e: KeyboardEvent) => {
            if (e.key !== "Escape" || e.defaultPrevented) return;
            // Se queda con el Escape: cierra el editor y no el dock entero.
            e.preventDefault();
            alCerrar();
        };
        window.addEventListener("keydown", alTeclear, true);
        return () => window.removeEventListener("keydown", alTeclear, true);
    }, [alCerrar]);
    return (
        <div
            className="fixed inset-0 z-[90] flex items-end justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-6"
            data-editor-dock-ventana=""
        >
            <button
                type="button"
                aria-label="Cerrar el editor del dock"
                tabIndex={-1}
                onClick={alCerrar}
                data-editor-dock-fondo=""
                className="absolute inset-0 cursor-default bg-black/45 backdrop-blur-[2px]"
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="titulo-editor-dock"
                className="relative flex w-full max-w-3xl max-h-[calc(100dvh-1.5rem)] flex-col sm:max-h-[min(85dvh,52rem)]"
            >
                {children}
            </div>
        </div>
    );
}

function DockEditor({
    items, folders, onToggle, onMove, onReorder, onReset, onClose,
    onAddFolder, onRenameFolder, onRemoveFolder, onToggleItemInFolder,
    funciones, onCambiarFunciones,
}: {
    /** Funciones rápidas (DCK1220A): cuáles se ven y en qué lado del dock. */
    funciones: ConfigFuncionBasica[];
    onCambiarFunciones: (next: ConfigFuncionBasica[]) => void;
    items: DockItemConfig[];
    folders: DockFolderConfig[];
    onToggle: (id: string) => void;
    onMove: (id: string, direction: -1 | 1) => void;
    /** Arrastra `sourceId` hasta la posición de `targetId`. */
    onReorder: (sourceId: string, targetId: string) => void;
    onReset: () => void;
    onClose: () => void;
    onAddFolder: () => void;
    onRenameFolder: (id: string, label: string) => void;
    onRemoveFolder: (id: string) => void;
    onToggleItemInFolder: (folderId: string, itemId: string) => void;
}) {
    // ¿En qué folder está cada item? (para mostrarlo en su fila).
    const folderOfItem = (itemId: string) => folders.find((f) => f.itemIds.includes(itemId));

    // ── Arrastrar para reordenar (drag & drop nativo, complementa ←→) ──
    const [dragId, setDragId] = useState<string | null>(null);
    const [overId, setOverId] = useState<string | null>(null);

    return (
        <div className="flex min-h-0 flex-col overflow-hidden bg-card/80 backdrop-blur-2xl border border-foreground/15 rounded-3xl shadow-2xl">
            {/* (DCK1220B) Cabecera fija: «Cerrar» a la izquierda, siempre a la vista; lo demás se desplaza debajo. */}
            <div className="flex shrink-0 items-center gap-2 border-b border-foreground/10 px-3 py-2.5 sm:px-4">
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Cerrar el editor del dock"
                    title="Cerrar"
                    data-editor-cerrar=""
                    className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-foreground/15 bg-foreground/5 text-foreground/80 transition-colors duration-200 hover:bg-foreground/10 hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70"
                >
                    <X className="h-5 w-5" />
                </button>
                <h4 id="titulo-editor-dock" className="flex-1 truncate text-xs uppercase tracking-wider font-bold text-foreground/80">
                    Personalizar dock
                </h4>
                <div className="flex shrink-0 gap-1.5">
                    <button onClick={onReset} className="text-[10px] flex items-center gap-1 px-2 py-1 rounded-full border border-foreground/10 hover:bg-foreground/5">
                        <RotateCcw className="w-3 h-3" /> Restablecer
                    </button>
                    <button onClick={onClose} className="text-[10px] flex items-center gap-1 px-2 py-1 rounded-full border border-foreground/10 hover:bg-foreground/5">
                        <Check className="w-3 h-3" /> Listo
                    </button>
                </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pt-3">
            <p className="text-[10px] text-muted-foreground mb-3">
                Activa o desactiva los iconos y reordénalos. Agrúpalos en folders expandibles: en el dock, un folder se toca para desplegar sus accesos y se vuelve a plegar. Los items "Hermes" (Agente, Cerebro, Skills, Tools, Sentidos, MCPs) son opciones predeterminadas que puedes mostrar u ocultar.
            </p>

            <EditorFuncionesRapidas funciones={funciones} onCambiar={onCambiarFunciones} />

            {/* ── Folders expandibles ── */}
            <div className="mb-3 rounded-2xl border border-foreground/10 bg-foreground/[0.02] p-2.5">
                <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-foreground/70 flex items-center gap-1.5">
                        <Folder className="w-3.5 h-3.5" /> Folders
                    </span>
                    <button
                        onClick={onAddFolder}
                        className="text-[10px] flex items-center gap-1 px-2 py-1 rounded-full border border-foreground/10 hover:bg-foreground/5"
                    >
                        <FolderPlus className="w-3 h-3" /> Nuevo folder
                    </button>
                </div>
                {folders.length === 0 ? (
                    <p className="text-[10px] text-muted-foreground/70 px-1 py-1">
                        Aún no tienes folders. Crea uno y asígnale accesos desde la lista de abajo para agruparlos.
                    </p>
                ) : (
                    <div className="space-y-2">
                        {folders.map((f) => {
                            const FIcon = ICON_MAP[f.iconKey] ?? Folder;
                            const childLabels = f.itemIds
                                .map((id) => items.find((it) => it.id === id)?.label)
                                .filter(Boolean) as string[];
                            return (
                                <div key={f.id} className="rounded-xl border border-foreground/10 bg-foreground/[0.03] p-2">
                                    <div className="flex items-center gap-2">
                                        <FIcon className="w-4 h-4 shrink-0 text-foreground/70" />
                                        <input
                                            value={f.label}
                                            onChange={(e) => onRenameFolder(f.id, e.target.value)}
                                            className="flex-1 min-w-0 bg-transparent border-b border-foreground/15 focus:border-foreground/40 outline-none text-xs font-medium px-0.5 py-0.5"
                                            placeholder="Nombre del folder"
                                        />
                                        <span className="text-[9px] text-muted-foreground/60 tabular-nums">{childLabels.length}</span>
                                        <button
                                            onClick={() => onRemoveFolder(f.id)}
                                            title="Eliminar folder (sus accesos vuelven al dock)"
                                            className="p-1 hover:bg-rose-500/15 hover:text-rose-300 rounded"
                                        >
                                            <Trash2 className="w-3 h-3" />
                                        </button>
                                    </div>
                                    {childLabels.length > 0 && (
                                        <div className="mt-1.5 flex flex-wrap gap-1">
                                            {childLabels.map((l, i) => (
                                                <span key={i} className="text-[9px] px-1.5 py-0.5 rounded-full bg-foreground/10 text-foreground/70">{l}</span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <p className="text-[9px] text-muted-foreground/70 mb-1.5 flex items-center gap-1">
                <GripVertical className="w-2.5 h-2.5" /> Arrastra el asa para reordenar, o usa las flechas.
            </p>
            <div className="grid sm:grid-cols-2 gap-1.5 max-h-72 overflow-y-auto">
                {items.map((it) => {
                    const Icon = ICON_MAP[it.iconKey] ?? FALLBACK_ICON;
                    const inFolder = folderOfItem(it.id);
                    return (
                        <div
                            key={it.id}
                            draggable
                            onDragStart={(e) => { setDragId(it.id); try { e.dataTransfer.effectAllowed = 'move'; } catch { /* noop */ } }}
                            onDragEnter={() => { if (dragId && dragId !== it.id) setOverId(it.id); }}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                                e.preventDefault();
                                if (dragId && dragId !== it.id) onReorder(dragId, it.id);
                                setDragId(null);
                                setOverId(null);
                            }}
                            onDragEnd={() => { setDragId(null); setOverId(null); }}
                            className={cn(
                                'flex items-center gap-2 px-2 py-1.5 rounded-lg border text-xs transition-colors duration-150',
                                it.enabled
                                    ? 'border-foreground/15 bg-foreground/[0.03]'
                                    : 'border-foreground/5 bg-foreground/[0.01] opacity-60',
                                dragId === it.id && 'opacity-40',
                                overId === it.id && 'border-primary/50 bg-primary/10',
                            )}
                        >
                            <span
                                className="shrink-0 cursor-grab active:cursor-grabbing text-muted-foreground/50 hover:text-muted-foreground touch-none"
                                title="Arrastrar para reordenar"
                                aria-hidden
                            >
                                <GripVertical className="w-3.5 h-3.5" />
                            </span>
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="flex-1 truncate font-medium">
                                {it.label}
                                {inFolder && (
                                    <span className="ml-1 inline-flex items-center gap-0.5 text-[8px] text-muted-foreground/70 align-middle">
                                        <Folder className="w-2.5 h-2.5" />{inFolder.label}
                                    </span>
                                )}
                            </span>
                            {/* Asignar a folder (si hay folders). */}
                            {folders.length > 0 && (
                                <select
                                    value={inFolder?.id ?? ''}
                                    onChange={(e) => {
                                        const target = e.target.value;
                                        if (!target) {
                                            // Quitar de su folder actual (si lo hay).
                                            if (inFolder) onToggleItemInFolder(inFolder.id, it.id);
                                        } else {
                                            onToggleItemInFolder(target, it.id);
                                        }
                                    }}
                                    title="Asignar este acceso a un folder"
                                    className="max-w-[84px] bg-foreground/5 border border-foreground/10 rounded px-1 py-0.5 text-[9px] text-foreground/80 outline-none"
                                >
                                    <option value="">Sin folder</option>
                                    {folders.map((f) => (
                                        <option key={f.id} value={f.id}>{f.label}</option>
                                    ))}
                                </select>
                            )}
                            <button onClick={() => onMove(it.id, -1)} className="p-1 hover:bg-foreground/10 rounded">
                                <ArrowLeft className="w-3 h-3" />
                            </button>
                            <button onClick={() => onMove(it.id, 1)} className="p-1 hover:bg-foreground/10 rounded">
                                <ArrowRight className="w-3 h-3" />
                            </button>
                            <button onClick={() => onToggle(it.id)} className="p-1 hover:bg-foreground/10 rounded">
                                {it.enabled ? <Check className="w-3 h-3 text-emerald-400" /> : <X className="w-3 h-3 text-muted-foreground" />}
                            </button>
                        </div>
                    );
                })}
            </div>
            </div>
        </div>
    );
}

const ZONAS_FUNCIONES: { zona: ZonaDock; etiqueta: string }[] = [
    { zona: "izquierda", etiqueta: "Antes de las apps" },
    { zona: "centro", etiqueta: "Antes de las apps (segundo grupo)" },
    { zona: "derecha", etiqueta: "Después de las apps" },
];

/** Editor de funciones rápidas (DCK1220A): cuáles se ven, en qué lado y en qué orden. */
function EditorFuncionesRapidas({ funciones, onCambiar }: { funciones: ConfigFuncionBasica[]; onCambiar: (next: ConfigFuncionBasica[]) => void }) {
    const ordenadas = [...funciones].sort((a, b) =>
        ZONAS_FUNCIONES.findIndex((z) => z.zona === a.zona) - ZONAS_FUNCIONES.findIndex((z) => z.zona === b.zona) || a.orden - b.orden,
    );
    const catalogoCompleto = getCatalogoCompleto(funciones);
    return (
        <div className="mb-3 rounded-2xl border border-foreground/10 bg-foreground/[0.02] p-2.5" data-editor-funciones="">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-foreground/70">Funciones rápidas</span>
            <p className="mb-2 text-[10px] text-muted-foreground">
                Iconos sueltos separados de las apps por una línea. Elige cuáles se ven y en qué lado del dock.
            </p>
            <div className="grid gap-1.5 sm:grid-cols-2">
                {ordenadas.map((fn) => {
                    const cat = catalogoCompleto.find((c) => c.id === fn.id);
                    if (!cat) return null;
                    const esRutina = fn.id.startsWith("rutina:");
                    const iconName = esRutina ? (fn.iconoPersonalizado ?? "Repeat") : cat.icono;
                    const Icon = ICON_MAP[iconName as DockIconKey] ?? FALLBACK_ICON;
                    const mismaZona = ordenadas.filter((c) => c.zona === fn.zona);
                    const pos = mismaZona.findIndex((c) => c.id === fn.id);
                    return (
                        <div key={fn.id} className={cn("flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs transition-colors duration-150", fn.visible ? "border-foreground/15 bg-foreground/[0.03]" : "border-foreground/5 opacity-60")}>
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="flex-1 truncate font-medium">{cat.etiqueta}</span>
                            <select
                                value={fn.zona}
                                onChange={(e) => onCambiar(moverFuncion(funciones, fn.id, e.target.value as ZonaDock, 99))}
                                title="Dónde va en el dock"
                                aria-label={`Lado del dock para ${cat.etiqueta}`}
                                className="max-w-[112px] cursor-pointer rounded border border-foreground/10 bg-foreground/5 px-1 py-0.5 text-[9px] text-foreground/80 outline-none"
                            >
                                {ZONAS_FUNCIONES.map((z) => <option key={z.zona} value={z.zona}>{z.etiqueta}</option>)}
                            </select>
                            <button type="button" disabled={pos <= 0} onClick={() => onCambiar(moverFuncion(funciones, fn.id, fn.zona, pos - 1))} aria-label={`Mover ${cat.etiqueta} antes`} title="Mover antes" className="cursor-pointer rounded p-1 hover:bg-foreground/10 disabled:cursor-not-allowed disabled:opacity-30">
                                <ArrowLeft className="h-3 w-3" />
                            </button>
                            <button type="button" disabled={pos >= mismaZona.length - 1} onClick={() => onCambiar(moverFuncion(funciones, fn.id, fn.zona, pos + 1))} aria-label={`Mover ${cat.etiqueta} después`} title="Mover después" className="cursor-pointer rounded p-1 hover:bg-foreground/10 disabled:cursor-not-allowed disabled:opacity-30">
                                <ArrowRight className="h-3 w-3" />
                            </button>
                            <button type="button" onClick={() => onCambiar(toggleVisible(funciones, fn.id))} aria-pressed={fn.visible} aria-label={fn.visible ? `Ocultar ${cat.etiqueta}` : `Mostrar ${cat.etiqueta}`} title={fn.visible ? "Se ve en el dock" : "Oculta"} className="cursor-pointer rounded p-1 hover:bg-foreground/10">
                                {fn.visible ? <Check className="h-3 w-3 text-emerald-400" /> : <X className="h-3 w-3 text-muted-foreground" />}
                            </button>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
