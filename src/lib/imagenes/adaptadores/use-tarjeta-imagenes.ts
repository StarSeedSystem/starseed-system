"use client";
/**
 * Imágenes locales de Astraura · HOOK de la tarjeta de opciones (IMG1011C-parte 2). Contrato: architecture/astraura-imagenes.md §4–§6.
 *
 * Planifica las opciones (planImagen, sin modificación) y las sirve con prompt y, al generarse, con
 * su URL: cada acción es honesta — variar replanifica con SEMILLAS nuevas del mismo modelo, la
 * Protomolécula, la referencia 3D y el borrador de publicación piden una imagen ya generada y
 * guardan la atribución (modelo · licencia · repositorio) donde vaya a parar el archivo. «Elegir»
 * ejecuta ESA opción (su capa, su modelo, su semilla); si su capa no responde y la imagen sale de otro
 * servicio, la opción pasa a decirlo: nunca se atribuye a un modelo una imagen que no hizo.
 */
import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { planImagen, type PeticionImagen, type OpcionImagen, type NeuronaImg } from "../plan";
import { MODELOS_IMAGEN, modeloPorId } from "../modelos";
import { ejecutarOpcionReal, recolectarNeuronasImagen } from "@/ai/astraura/media/proveedor-neuronas";
import { generarImagen } from "@/lib/aurora/generate/service-generation";
import { abrirEnProtomolecula as editorProtomolecula } from "@/lib/protomolecula/editor";
import { guardarEnBiblioteca } from "@/lib/library";
import { usarComoReferencia3D } from "@/lib/avatares/referencia3d";
import { borradorPublicacion } from "@/lib/publicacion/borrador";
import { useMallaNeuronasEstado } from "@/lib/network/malla-neuronas";

/**
 * Una opción de la tarjeta: la del plan más su prompt y, si ya se generó, su URL y su marca.
 * `procedencia` = el servicio que la hizo de verdad cuando no fue el que decía el plan.
 */
export type OpcionTarjeta = OpcionImagen & { prompt?: string; url?: string; elegida?: boolean; procedencia?: string };

/** Lo que dice la licencia de la web gratis (no hay modelo propio que citar). */
export const LICENCIA_WEB_GRATIS = "Pollinations no declara licencia propia del resultado";

/** La petición por defecto: comparar varios modelos, calidad primero, sin pago ni referencia. */
export const PETICION_DEFECTO: PeticionImagen = {
  opciones: 4, prioridad: "calidad", comercial: false, necesita: ["texto-a-imagen"],
  conReferencia: false, permisoRemoto: false, permitirDePago: false,
};

/** Atribución visible de una opción: modelo · licencia · repositorio (la tarjeta la enseña y la Biblioteca la guarda). */
export function atribucionDe(opcion: Pick<OpcionTarjeta, "modelo"> & Partial<Pick<OpcionTarjeta, "capa" | "procedencia">>): string {
  const m = opcion.modelo;
  if (m) return `${m.nombre} · licencia: ${m.licencia} · repositorio: https://huggingface.co/${m.hf}`;
  if (opcion.capa === "web-gratis") return `Web gratis (Pollinations) · ${LICENCIA_WEB_GRATIS}`;
  if (opcion.procedencia) return `Generada con ${opcion.procedencia} · licencia: la de ese servicio`;
  return "Modelo a decidir por el plan";
}

/** La misma opción, por modelo y semilla. */
const mismaOpcion = (a: OpcionImagen, b: OpcionImagen): boolean => a.modelo?.id === b.modelo?.id && a.semilla === b.semilla;

/** Título en la Biblioteca (igual que el de `generarImagen`: la Biblioteca no la guarda dos veces). */
const tituloDe = (o: OpcionTarjeta): string => `Imagen: ${o.prompt?.slice(0, 60) || o.modelo?.nombre || "de Astraura"}`;

/** Semilla base de 31 bits: los motores no aceptan los milisegundos enteros del reloj. */
const semillaDeAhora = (): number => Date.now() % 2_000_000_000;

const mensajeDe = (err: unknown, defecto: string): string => (err instanceof Error && err.message ? err.message : defecto);

/**
 * La opción tras generarla por el camino de respaldo: si el resultado dice qué servicio la hizo, manda ese
 * dato y se quita el modelo del plan. Sin ese dato no se cambia nada.
 */
export function conProcedenciaReal(opcion: OpcionTarjeta, resultado: unknown): OpcionTarjeta {
  const data = (resultado as { data?: { serviceId?: unknown } } | null | undefined)?.data;
  const servicio = typeof data?.serviceId === "string" ? data.serviceId.trim() : "";
  if (!servicio) return opcion;
  const web = servicio === "pollinations";
  if (web && opcion.capa === "web-gratis") return opcion;
  return {
    ...opcion,
    modelo: null,
    neuronaId: undefined,
    ...(web ? { capa: "web-gratis" as const, motor: "pollinations" as const } : {}),
    procedencia: web ? "la web gratis (Pollinations)" : servicio,
    motivo: `${opcion.modelo?.nombre ?? "La opción del plan"} no respondió; la imagen salió de ${web ? "la web gratis (Pollinations)" : servicio}.`,
  };
}

/** Web gratis con LA semilla de la opción (sin esto, todas las variaciones darían lo mismo). */
async function webGratis(prompt: string, semilla: number): Promise<{ url?: string } | null> {
  const { generateImage } = await import("@/ai/astraura/media/media-gen");
  const r = await generateImage({ prompt, seed: semilla, provider: "pollinations" });
  return r.ok && r.url ? { url: r.url } : null;
}

/** Extrae la URL honesta del resultado de `generarImagen` (nunca inventa un archivo). */
export function urlDeResultado(resultado: unknown): string | null {
  const data = (resultado as { data?: unknown } | null | undefined)?.data;
  const url = data && typeof data === "object" && "url" in data ? (data as { url?: unknown }).url : undefined;
  return typeof url === "string" && url.trim() ? url : null;
}

/** Adjunta el prompt a cada opción del plan: después «elegir» y «variar» lo necesitan. */
export function opcionesConPrompt(opciones: readonly OpcionImagen[], prompt: string): OpcionTarjeta[] {
  return opciones.map((o) => ({ ...o, prompt }));
}

/** De las opciones nuevas de «variar» se queda solo con las semillas que la tarjeta aún no tiene. */
export function semillasNuevas(previas: readonly OpcionImagen[], nuevas: readonly OpcionImagen[]): OpcionImagen[] {
  const usadas = new Set(previas.map((o) => `${o.modelo?.id ?? "sin"}#${o.semilla}`));
  return nuevas.filter((o) => !usadas.has(`${o.modelo?.id ?? "sin"}#${o.semilla}`));
}

/** Con `iniciales` (chat, agente o bot que ya planificó) la tarjeta parte de esas opciones; si no, de `generarOpciones`. */
export function useTarjetaImagenes(iniciales?: readonly OpcionTarjeta[]) {
  const [opciones, setOpciones] = useState<OpcionTarjeta[]>(() => [...(iniciales ?? [])]);
  const [descartes, setDescartes] = useState<string[]>([]);
  const [cargando, setCargando] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [referencia3D, setReferencia3D] = useState<{ url: string; nombre: string } | null>(null);
  const peticionRef = useRef<PeticionImagen>(PETICION_DEFECTO);
  const turnoRef = useRef(0);
  const { misDispositivos } = useMallaNeuronasEstado();

  // Quien monta la tarjeta puede pasar un array nuevo en cada render: solo se vuelve a tomar si cambió de verdad.
  const firma = iniciales ? JSON.stringify(iniciales.map((o) => [o.modelo?.id, o.capa, o.semilla, o.url, o.elegida, o.prompt])) : null;
  const inicialesRef = useRef(iniciales);
  inicialesRef.current = iniciales;
  const firmaRef = useRef(firma);
  useEffect(() => {
    if (firma === firmaRef.current) return;
    firmaRef.current = firma;
    if (inicialesRef.current) setOpciones([...inicialesRef.current]);
  }, [firma]);

  const neuronas: NeuronaImg[] = useMemo(() => misDispositivos.map((d) => ({
    id: d.neuronId,
    capa: d.esEsteDispositivo ? "dispositivo" : "neurona",
    gpu: "ninguna",
    vramGB: null,
    ramLibreGB: 8,
    motores: ["sdcpp", "onnx-web"],
    instalados: (d as { instalados?: readonly string[] }).instalados ?? [],
    ocupada: false,
    medidas: {},
  })), [misDispositivos]);
  // Por referencia: un latido de la malla no debe replanificar ni borrar lo ya generado.
  const neuronasRef = useRef<NeuronaImg[]>(neuronas);
  neuronasRef.current = neuronas;
  const recolectadasRef = useRef<NeuronaImg[]>([]);
  /** Las que publican su servicio de imágenes mandan; las demás de la malla solo completan la lista. */
  const todasLasNeuronas = useCallback((): NeuronaImg[] => {
    const reales = recolectadasRef.current;
    return [...reales, ...neuronasRef.current.filter((n) => !reales.some((x) => x.id === n.id))];
  }, []);

  /**
   * Generar las opciones: plan por capas con el catálogo completo, el prompt pegado a cada una.
   * La petición llega tal cual la escriba la capa de arriba; lo que falte lo completa
   * PETICION_DEFECTO (comparar varios modelos, calidad primero, sin pago ni referencia).
   */
  const generarOpciones = useCallback(async (peticion: Partial<PeticionImagen> & { prompt?: string }) => {
    const turno = ++turnoRef.current;
    setCargando(true);
    setError(null);
    setAviso(null);
    try {
      const completa: PeticionImagen = { ...PETICION_DEFECTO, ...peticion };
      peticionRef.current = completa;
      // Capacidades del último latido (con su caché de 5 min): no es un sondeo.
      recolectadasRef.current = (await recolectarNeuronasImagen().catch(() => [])) ?? [];
      if (turno !== turnoRef.current) return;
      const plan = planImagen(completa, todasLasNeuronas(), semillaDeAhora(), MODELOS_IMAGEN);
      setOpciones(opcionesConPrompt(plan.opciones, peticion.prompt?.trim() ?? ""));
      setDescartes([
        ...(recolectadasRef.current.length ? [] : ["Ninguna neurona tuya tiene encendido el servicio de imágenes: no hay opciones en tus aparatos."]),
        ...new Set(plan.descartes ?? []),
      ]);
    } catch (err) {
      if (turno === turnoRef.current) setError(mensajeDe(err, "No pude planificar las opciones de imagen"));
    } finally {
      if (turno === turnoRef.current) setCargando(false);
    }
  }, [todasLasNeuronas]);

  /** Marca como elegida una opción que YA tiene imagen, sin volver a generarla. */
  const marcarElegida = useCallback((opcion: OpcionTarjeta): void => {
    setOpciones((prev) => prev.map((o) => ({ ...o, elegida: mismaOpcion(o, opcion) })));
    setError(null);
  }, []);

  /** Elegir: ejecuta esa opción en su capa; si no responde, el servicio enrutado (web gratis como suelo), y se dice. */
  const elegirOpcion = useCallback(async (opcion: OpcionTarjeta): Promise<string | null> => {
    if (!opcion.prompt) {
      setError("Esa opción no lleva prompt: genera las opciones otra vez.");
      return null;
    }
    if (opcion.url) {
      marcarElegida(opcion);
      return opcion.url;
    }
    const prompt = opcion.prompt;
    setCargando(true);
    setError(null);
    setAviso(null);
    try {
      let hecha: OpcionTarjeta = opcion;
      let url = (await ejecutarOpcionReal(opcion, prompt, (semilla) => webGratis(prompt, semilla)).catch(() => null))?.url ?? null;
      if (!url) {
        const p = peticionRef.current;
        if (p.conReferencia && !p.permisoRemoto) {
          setError(`${opcion.modelo?.nombre ?? "Esa opción"} no respondió, y sin tu permiso no llevo la petición fuera de tus neuronas.`);
          return null;
        }
        const resultado = await generarImagen(prompt);
        url = urlDeResultado(resultado);
        hecha = conProcedenciaReal(opcion, resultado);
      }
      if (!url) {
        setError(`No salió archivo de ${opcion.modelo?.nombre ?? "el modelo elegido"}: prueba otra opción.`);
        return null;
      }
      const lista: OpcionTarjeta = { ...hecha, url, elegida: true };
      setOpciones((prev) => prev.map((o) => (mismaOpcion(o, opcion) ? lista : { ...o, elegida: false })));
      try {
        await guardarEnBiblioteca({ kind: "image", title: tituloDe(lista), url, origin: atribucionDe(lista) });
        setAviso("Imagen generada y guardada en tu Biblioteca.");
      } catch (err) {
        setError(`La imagen está lista, pero no se guardó en la Biblioteca: ${mensajeDe(err, "error desconocido")}`);
      }
      return url;
    } catch (err) {
      setError(mensajeDe(err, "No pude generar la imagen elegida"));
      return null;
    } finally {
      setCargando(false);
    }
  }, [marcarElegida]);

  /** Variar: replanifica con SOLO ese modelo y semilla nueva; añade las que la tarjeta no tuviera. */
  const variarOpcion = useCallback((opcion: OpcionTarjeta): OpcionTarjeta[] => {
    const modelo = opcion.modelo?.id ? modeloPorId(opcion.modelo.id) : undefined;
    let nuevas: OpcionTarjeta[];
    if (modelo) {
      const plan = planImagen(peticionRef.current, todasLasNeuronas(), semillaDeAhora(), [modelo]);
      // El plan rellena con la web gratis: eso no sería una variación de ESTE modelo.
      nuevas = semillasNuevas(opciones, plan.opciones)
        .filter((o) => o.modelo?.id === modelo.id)
        .map((o) => ({ ...o, prompt: opcion.prompt }));
    } else if (opcion.motor === "pollinations") {
      const base = Math.max(semillaDeAhora(), ...opciones.map((o) => o.semilla)) + 1;
      nuevas = [0, 1].map((i) => ({ ...opcion, semilla: base + i, url: undefined, elegida: false, motivo: "Otra semilla en la web gratis (Pollinations)." }));
    } else {
      setError("No sé qué modelo variar: la opción no lleva modelo identificado.");
      return [];
    }
    if (!nuevas.length) {
      setError(`No hay más semillas distintas de ${modelo?.nombre} ahora mismo: prueba más tarde o cambia de modelo.`);
      return [];
    }
    setOpciones((prev) => [...prev, ...nuevas]);
    setError(null);
    return nuevas;
  }, [opciones, todasLasNeuronas]);

  /** Editar en la Protomolécula: abre la imagen YA generada en su lienzo (la orbe, o su página si está apagada). */
  const editarProtomolecula = useCallback(async (destino: OpcionTarjeta | string): Promise<void> => {
    const url = typeof destino === "string" ? destino : destino.url;
    if (!url) {
      setError("Primero elige la opción: la Protomolécula edita una imagen ya generada.");
      return;
    }
    try {
      const r = await editorProtomolecula.abrirProtomoleculaEditor(url);
      setError(r?.ok === false ? r.motivo : null);
    } catch (err) {
      setError(mensajeDe(err, "No pude abrir la Protomolécula"));
    }
  }, []);

  /** Ampliar: devuelve la URL de la imagen para verla grande (la tarjeta monta el diálogo). */
  const ampliar = useCallback((opcion: OpcionTarjeta): string | null => {
    if (!opcion.url) {
      setError("Esa opción aún no tiene imagen: elige la opción para tener su archivo.");
      return null;
    }
    return opcion.url;
  }, []);

  /** Usar como referencia para 3D (G3D1011E): pide una imagen ya generada en la tarjeta. */
  const usarReferencia3D = useCallback(async (opcion: OpcionTarjeta): Promise<void> => {
    if (!opcion.url) {
      setError("Sin imagen generada no hay referencia 3D: elige primero la opción.");
      return;
    }
    try {
      await usarComoReferencia3D(opcion.url);
      setReferencia3D({ url: opcion.url, nombre: tituloDe(opcion) });
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, "No pude usar la imagen como referencia 3D"));
    }
  }, []);

  /** Guardar en la Biblioteca: archivo ya generado, con su atribución completa en el origen. */
  const guardarOpcion = useCallback(async (opcion: OpcionTarjeta): Promise<{ id: string } | null> => {
    if (!opcion.url) {
      setError("Guarda una opción ya generada: elige primero para tener su archivo.");
      return null;
    }
    try {
      const guardada = await guardarEnBiblioteca({ kind: "image", title: tituloDe(opcion), url: opcion.url, origin: atribucionDe(opcion) });
      setAviso("Guardada en tu Biblioteca.");
      setError(null);
      return guardada;
    } catch (err) {
      setError(mensajeDe(err, "No pude guardar la imagen en la Biblioteca"));
      return null;
    }
  }, []);

  /** Borrador de publicación: abre el compositor con la imagen y su atribución; no publica nada. */
  const crearBorrador = useCallback(async (opcion: OpcionTarjeta): Promise<void> => {
    if (!opcion.url) {
      setError("El borrador necesita una imagen ya generada: elige primero la opción.");
      return;
    }
    try {
      const r = await borradorPublicacion({ url: opcion.url, titulo: tituloDe(opcion), atribucion: atribucionDe(opcion) });
      setError(r?.ok === false ? r.motivo : null);
    } catch (err) {
      setError(mensajeDe(err, "No pude crear el borrador de publicación"));
    }
  }, []);

  /** La API de la tarjeta: presentación (parte 1) y pruebas consumen exactamente esto. */
  return {
    opciones,
    /** Por qué no están los demás modelos (licencia, no caben, sin permiso…). */
    descartes,
    cargando,
    error,
    aviso,
    /** La imagen que el diálogo 3D debe abrir (null mientras no se pida). */
    referencia3D,
    generarOpciones,
    elegirOpcion,
    marcarElegida,
    variarOpcion,
    abrirEnProtomolecula: { abrirProtomoleculaEditor: editarProtomolecula },
    ampliar,
    usarComoReferencia3D: usarReferencia3D,
    guardarEnBiblioteca: guardarOpcion,
    borradorPublicacion: crearBorrador,
  };
}
