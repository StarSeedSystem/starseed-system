"use client";

/**
 * LAB1220G · sección «Pruebas» de MetaGenesis (tema «Red y nodos», dentro de «Capas y pruebas»).
 * ─────────────────────────────────────────────────────────────────────────────
 * Elegir origen, destino, ruta (carril, relevo, vetar el directo) y carga, o «probar todo» con la matriz generada desde
 * la topología REAL; ver el avance en vivo, el mapa de la ruta tal como la dio el resultado, el historial y la
 * comparación entre versiones de la app.
 *
 * Sin botones de adorno: lo que no se puede lanzar desde esta neurona está deshabilitado y dice por qué.
 * Lo no medido se dice «sin medir»; nunca se dibuja una ruta que no vino en el resultado.
 */

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import {
    entradaManual,
    type CargaMatriz,
    type CarrilPrueba,
    type EntradaMatriz,
    type MatrizPruebas,
    type TopologiaPruebas,
} from "@/lib/banco-llamadas/generador-matriz";
import {
    canalOrdenesListo,
    correrTanda,
    estadoPruebas,
    generarMatrizReal,
    guardarProgramada,
    leerHistorial,
    leerProgramada,
    pararTanda,
    suscribirPruebas,
    yoReal,
    type EstadoPruebas,
    type Programada,
    type ResultadoTanda,
} from "@/lib/banco-llamadas/pruebas-malla-real";
import { compararVersiones, resumenPorVersion, ultimosResultados, type RegistroPrueba } from "@/lib/banco-llamadas/tandas-pruebas";

export interface DepsPanelPruebas {
    generar: () => Promise<MatrizPruebas & { topologia: TopologiaPruebas }>;
    correr: (entradas: readonly EntradaMatriz[]) => Promise<ResultadoTanda>;
    parar: () => void;
    estado: () => EstadoPruebas;
    suscribir: (cb: () => void) => () => void;
    historial: () => RegistroPrueba[];
    yo: () => string;
    canalListo: () => Promise<boolean>;
    programada: () => Programada;
    guardarProgramada: (p: Programada) => void;
    ahora: () => number;
}

const DEPS_REALES: DepsPanelPruebas = {
    generar: () => generarMatrizReal(),
    correr: (e) => correrTanda(e),
    parar: pararTanda,
    estado: estadoPruebas,
    suscribir: suscribirPruebas,
    historial: leerHistorial,
    yo: yoReal,
    canalListo: canalOrdenesListo,
    programada: leerProgramada,
    guardarProgramada,
    ahora: () => Date.now(),
};

const CARRILES: Array<{ v: CarrilPrueba | "auto"; t: string }> = [
    { v: "auto", t: "Automático (el que elija la malla)" },
    { v: "lan-tcp", t: "Red local (lan-tcp)" },
    { v: "ble-gatt", t: "Bluetooth GATT (ble-gatt)" },
    { v: "ble-l2cap", t: "Bluetooth L2CAP (ble-l2cap)" },
    { v: "wifi-direct", t: "Wi-Fi Direct (wifi-direct)" },
    { v: "wifi-aware", t: "Wi-Fi Aware (wifi-aware)" },
    { v: "cuenta", t: "Por la cuenta (cuenta)" },
];
const CARGAS: Array<{ v: CargaMatriz; t: string }> = [
    { v: "mensaje", t: "Mensaje" },
    { v: "archivo", t: "Archivo de 1 MB" },
    { v: "llamada", t: "Llamada corta" },
    { v: "internet", t: "Internet por una puerta" },
];

/** Motivo legible de una entrada que aún no se puede lanzar con la orden universal. */
function textoNoSoportada(m: string): string {
    if (m.includes("carga-internet"))
        return "La prueba de internet aún no viaja como orden universal: lánzala desde la Mac con «pruebas_malla.py matriz lanzar --puertas …».";
    if (m.includes("llamada-con-carril-fijo")) return "La llamada aún no se puede forzar por un carril: déjala en «Automático».";
    if (m.includes("llamada-con-relevo")) return "La llamada aún no se puede forzar por un relevo ni vetando el directo.";
    if (m.includes("multisalto")) return "Más de un relevo aún no está soportado.";
    if (m.includes("relevo-con-carril-fijo")) return "Con relevo, el carril tiene que quedar en «Automático» (cada tramo elige el suyo).";
    return `Aún no se puede lanzar: ${m}.`;
}

const ESTADO_TEXTO: Record<string, string> = {
    ok: "Bien",
    fallo: "Falló",
    "sin-respuesta": "Sin respuesta",
    rechazada: "Rechazada",
    "sin-medir": "Sin medir",
    "no-soportada": "No soportada aún",
};

export function PanelPruebasMalla({ deps = DEPS_REALES }: { deps?: DepsPanelPruebas }) {
    const estado = useSyncExternalStore(deps.suscribir, deps.estado, deps.estado);
    const [matriz, setMatriz] = useState<(MatrizPruebas & { topologia: TopologiaPruebas }) | null>(null);
    const [errorMatriz, setErrorMatriz] = useState<string | null>(null);
    const [canal, setCanal] = useState(false);
    const [historial, setHistorial] = useState<RegistroPrueba[]>(() => deps.historial());
    const [programada, setProgramada] = useState<Programada>(() => deps.programada());
    const [rutaDe, setRutaDe] = useState<RegistroPrueba | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);
    const yo = useMemo(() => deps.yo(), [deps]);

    const [origen, setOrigen] = useState("");
    const [destino, setDestino] = useState("");
    const [carril, setCarril] = useState<CarrilPrueba | "auto">("auto");
    const [relevo, setRelevo] = useState("");
    const [vetar, setVetar] = useState(false);
    const [carga, setCarga] = useState<CargaMatriz>("mensaje");

    const recargar = useCallback(() => {
        deps
            .generar()
            .then((m) => {
                setMatriz(m);
                setErrorMatriz(null);
            })
            .catch((e: unknown) => setErrorMatriz(e instanceof Error ? e.message : "no se pudo leer la topología"));
        deps.canalListo().then(setCanal).catch(() => setCanal(false));
        setHistorial(deps.historial());
    }, [deps]);
    useEffect(recargar, [recargar]);

    const neuronas = useMemo(() => (matriz?.topologia.neuronas ?? []).filter((n) => n.propia), [matriz]);
    useEffect(() => {
        if (!origen && neuronas.length) setOrigen(neuronas.find((n) => n.id === yo)?.id ?? neuronas[0].id);
    }, [neuronas, origen, yo]);
    const nombre = useCallback(
        (id: string) => matriz?.topologia.neuronas.find((n) => n.id === id)?.nombre ?? `${id.slice(0, 8)}…`,
        [matriz],
    );

    // ── prueba elegida a mano ──
    const manual = useMemo(() => {
        if (!origen || !destino || origen === destino) return null;
        return entradaManual(
            { origen, destino, carril, relevo: relevo || null, vetarDirecto: vetar, carga },
            { ahora: deps.ahora(), historial: ultimosResultados(historial) },
        );
    }, [origen, destino, carril, relevo, vetar, carga, deps, historial]);
    const sinCanalParaOrigen = !!origen && origen !== yo && !canal;
    const motivoManual: string | null = estado.corriendo
        ? "Hay una tanda en marcha: espera a que termine o párala."
        : !origen || !destino
          ? "Elige origen y destino."
          : origen === destino
            ? "El origen y el destino tienen que ser neuronas distintas."
            : manual?.noSoportada
              ? textoNoSoportada(manual.noSoportada)
              : sinCanalParaOrigen
                ? "El canal de órdenes no está arrancado en esta neurona: solo se pueden lanzar pruebas que salen de aquí."
                : null;

    // ── probar todo ──
    const todas = matriz?.entradas.filter((e) => !e.noSoportada) ?? [];
    const lanzables = canal ? todas : todas.filter((e) => e.origen === yo);
    const motivoTodo: string | null = estado.corriendo
        ? "Hay una tanda en marcha."
        : !matriz
          ? errorMatriz
              ? `No se pudo generar la matriz: ${errorMatriz}.`
              : "Leyendo la topología…"
          : lanzables.length === 0
            ? matriz.avisos.length
                ? "No hay pruebas que se puedan lanzar desde aquí ahora mismo: mira el aviso de arriba."
                : "No hay pruebas que se puedan lanzar desde aquí ahora mismo."
            : null;

    const lanzar = async (entradas: readonly EntradaMatriz[]) => {
        setAviso(null);
        const r = await deps.correr(entradas);
        if (r.motivo === "canal-sin-arrancar") setAviso("El canal de órdenes no está arrancado en esta neurona.");
        else if (r.motivo === "ocupado") setAviso("Ya hay una tanda en marcha.");
        else if (r.fallosEnviados === false)
            setAviso("Hubo fallos, pero el resumen para MetaGenesis no se pudo dejar: solo se guarda en la Mac (ruta local del banco).");
        setHistorial(deps.historial());
        if (r.registros.length) setRutaDe(r.registros[r.registros.length - 1]);
        recargar();
    };

    const cambiarProgramada = (activada: boolean) => {
        const p = { ...programada, activada };
        deps.guardarProgramada(p);
        setProgramada(p);
    };

    // ── historial y versiones ──
    const filas = useMemo(() => [...historial].sort((a, b) => b.t - a.t).slice(0, 40), [historial]);
    const versiones = useMemo(() => resumenPorVersion(historial), [historial]);
    const [vAntes, setVAntes] = useState("");
    const [vDespues, setVDespues] = useState("");
    useEffect(() => {
        if (versiones.length >= 2) {
            setVDespues((v) => v || versiones[0].version);
            setVAntes((v) => v || versiones[1].version);
        }
    }, [versiones]);
    const comparacion = useMemo(
        () => (vAntes && vDespues && vAntes !== vDespues ? compararVersiones(historial, vAntes, vDespues).filter((c) => c.cambio !== "igual") : []),
        [historial, vAntes, vDespues],
    );

    const av = estado.avance;
    const fecha = (t: number) => new Date(t).toLocaleString("es", { dateStyle: "short", timeStyle: "short" });

    return (
        <div className="space-y-6 text-sm">
            <p className="text-muted-foreground">
                Pruebas de transmisión entre tus neuronas (solo de tu cuenta). Cada prueba es una orden firmada que caduca a los 20
                minutos y no abre la sesión personal de ningún aparato.
            </p>
            {matriz?.avisos.map((a) => (
                <p key={a} role="note" className="text-amber-600">
                    {a}
                </p>
            ))}

            {/* ─── una prueba ─── */}
            <section aria-labelledby="pm-una" className="space-y-3">
                <h3 id="pm-una" className="font-semibold">
                    Una prueba
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                    <Campo id="pm-origen" etiqueta="Origen">
                        <select id="pm-origen" value={origen} onChange={(e) => setOrigen(e.target.value)} className="w-full rounded border bg-background p-1">
                            <option value="">—</option>
                            {neuronas.map((n) => (
                                <option key={n.id} value={n.id}>
                                    {n.nombre}
                                    {n.id === yo ? " (esta)" : ""}
                                </option>
                            ))}
                        </select>
                    </Campo>
                    <Campo id="pm-destino" etiqueta="Destino">
                        <select id="pm-destino" value={destino} onChange={(e) => setDestino(e.target.value)} className="w-full rounded border bg-background p-1">
                            <option value="">—</option>
                            {neuronas
                                .filter((n) => n.id !== origen)
                                .map((n) => (
                                    <option key={n.id} value={n.id}>
                                        {n.nombre}
                                        {n.puerta ? " (puerta a internet)" : ""}
                                    </option>
                                ))}
                        </select>
                    </Campo>
                    <Campo id="pm-carga" etiqueta="Carga">
                        <select id="pm-carga" value={carga} onChange={(e) => setCarga(e.target.value as CargaMatriz)} className="w-full rounded border bg-background p-1">
                            {CARGAS.map((c) => (
                                <option key={c.v} value={c.v}>
                                    {c.t}
                                </option>
                            ))}
                        </select>
                    </Campo>
                    <Campo id="pm-carril" etiqueta="Carril">
                        <select id="pm-carril" value={carril} onChange={(e) => setCarril(e.target.value as CarrilPrueba | "auto")} className="w-full rounded border bg-background p-1">
                            {CARRILES.map((c) => (
                                <option key={c.v} value={c.v}>
                                    {c.t}
                                </option>
                            ))}
                        </select>
                    </Campo>
                    <Campo id="pm-relevo" etiqueta="Relevo">
                        <select id="pm-relevo" value={relevo} onChange={(e) => setRelevo(e.target.value)} className="w-full rounded border bg-background p-1">
                            <option value="">Sin relevo</option>
                            {neuronas
                                .filter((n) => n.id !== origen && n.id !== destino)
                                .map((n) => (
                                    <option key={n.id} value={n.id}>
                                        {n.nombre}
                                    </option>
                                ))}
                        </select>
                    </Campo>
                    <div className="flex items-end gap-2">
                        <input id="pm-vetar" type="checkbox" checked={vetar} onChange={(e) => setVetar(e.target.checked)} />
                        <label htmlFor="pm-vetar">Vetar el directo</label>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Button onClick={() => manual && void lanzar([manual])} disabled={motivoManual !== null} aria-describedby={motivoManual ? "pm-motivo-manual" : undefined}>
                        Lanzar esta prueba
                    </Button>
                    {motivoManual && (
                        <span id="pm-motivo-manual" className="text-muted-foreground">
                            {motivoManual}
                        </span>
                    )}
                </div>
            </section>

            {/* ─── probar todo ─── */}
            <section aria-labelledby="pm-todo" className="space-y-3">
                <h3 id="pm-todo" className="font-semibold">
                    Probar todo
                </h3>
                <p className="text-muted-foreground">
                    La matriz sale de la topología real: cada par de neuronas por cada carril vivo, cada relevo posible (vetando el
                    directo) y cada carga. Primero lo que nunca se probó y lo que falló. Con topes de cantidad y de bytes.
                    {matriz && ` ${matriz.entradas.length} pruebas generadas, ${matriz.omitidas.length} omitidas por frecuencia o topes.`}
                </p>
                {!canal && (
                    <p>Sin canal de órdenes arrancado: «Probar todo» lanza solo las pruebas que salen de esta neurona.</p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                    <Button onClick={() => void lanzar(lanzables)} disabled={motivoTodo !== null} aria-describedby={motivoTodo ? "pm-motivo-todo" : undefined}>
                        Probar todo ({lanzables.length})
                    </Button>
                    <Button variant="outline" onClick={deps.parar} disabled={!estado.corriendo} title={estado.corriendo ? undefined : "No hay ninguna tanda en marcha."}>
                        Parar
                    </Button>
                    {motivoTodo && (
                        <span id="pm-motivo-todo" className="text-muted-foreground">
                            {motivoTodo}
                        </span>
                    )}
                </div>
                {estado.corriendo && av && (
                    <div className="space-y-1">
                        <div
                            role="progressbar"
                            aria-label="Avance de la tanda"
                            aria-valuemin={0}
                            aria-valuemax={av.total}
                            aria-valuenow={av.hechas}
                            className="h-2 w-full overflow-hidden rounded bg-muted"
                        >
                            <div className="h-full bg-primary" style={{ width: `${av.total ? (100 * av.hechas) / av.total : 0}%` }} />
                        </div>
                        <p aria-live="polite">
                            {av.hechas} de {av.total}
                            {av.actual && ` · ahora: ${nombre(av.actual.origen)} → ${nombre(av.actual.destino)} (${av.actual.carga}, ${av.actual.carril})`}
                        </p>
                    </div>
                )}
                {(estado.mensaje || aviso) && <p role="status">{aviso ?? estado.mensaje}</p>}
            </section>

            {/* ─── mapa ─── */}
            {rutaDe && (
                <section aria-labelledby="pm-mapa" className="space-y-2">
                    <h3 id="pm-mapa" className="font-semibold">
                        Ruta de la prueba: {nombre(rutaDe.origen)} → {nombre(rutaDe.destino)}
                    </h3>
                    <MapaRuta registro={rutaDe} nombre={nombre} />
                </section>
            )}

            {/* ─── historial ─── */}
            <section aria-labelledby="pm-hist" className="space-y-2">
                <h3 id="pm-hist" className="font-semibold">
                    Historial de esta neurona
                </h3>
                {filas.length === 0 ? (
                    <p className="text-muted-foreground">Aún no hay pruebas guardadas aquí.</p>
                ) : (
                    <table aria-label="Historial de pruebas" className="w-full text-left">
                        <thead>
                            <tr>
                                <th>Cuándo</th>
                                <th>Ruta</th>
                                <th>Carga</th>
                                <th>Resultado</th>
                                <th>Medida</th>
                                <th>Versión</th>
                                <th>
                                    <span className="sr-only">Mapa</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {filas.map((r) => (
                                <tr key={`${r.ordenId}-${r.t}`}>
                                    <td>{fecha(r.t)}</td>
                                    <td>
                                        {nombre(r.origen)} → {(r.relevos?.length ? r.relevos : r.relevo ? [r.relevo] : []).map((x) => `${nombre(x)} → `).join("")}
                                        {nombre(r.destino)} ({r.carril})
                                    </td>
                                    <td>{r.carga}</td>
                                    <td>
                                        {ESTADO_TEXTO[r.estado] ?? r.estado}
                                        {r.estado !== "ok" && r.motivo ? ` · ${r.motivo}` : ""}
                                    </td>
                                    <td>{typeof r.ms === "number" ? `${r.ms} ms` : "sin medir"}{typeof r.kbps === "number" ? ` · ${r.kbps} kbps` : ""}</td>
                                    <td>{r.version}</td>
                                    <td>
                                        <Button size="sm" variant="ghost" onClick={() => setRutaDe(r)} aria-label={`Ver ruta de ${nombre(r.origen)} a ${nombre(r.destino)}`}>
                                            Ver ruta
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>

            {/* ─── versiones ─── */}
            <section aria-label="Comparar versiones" className="space-y-2">
                <h3 className="font-semibold">Comparar versiones</h3>
                {versiones.length < 2 ? (
                    <p className="text-muted-foreground">Hace falta historial de al menos dos versiones de la app para comparar.</p>
                ) : (
                    <>
                        <div className="flex flex-wrap gap-3">
                            <Campo id="pm-v-antes" etiqueta="Antes">
                                <select id="pm-v-antes" value={vAntes} onChange={(e) => setVAntes(e.target.value)} className="rounded border bg-background p-1">
                                    {versiones.map((v) => (
                                        <option key={v.version} value={v.version}>
                                            {v.version} ({v.ok}/{v.total} bien)
                                        </option>
                                    ))}
                                </select>
                            </Campo>
                            <Campo id="pm-v-despues" etiqueta="Después">
                                <select id="pm-v-despues" value={vDespues} onChange={(e) => setVDespues(e.target.value)} className="rounded border bg-background p-1">
                                    {versiones.map((v) => (
                                        <option key={v.version} value={v.version}>
                                            {v.version} ({v.ok}/{v.total} bien)
                                        </option>
                                    ))}
                                </select>
                            </Campo>
                        </div>
                        {comparacion.length === 0 ? (
                            <p className="text-muted-foreground">Sin cambios entre esas dos versiones.</p>
                        ) : (
                            <ul className="space-y-1">
                                {comparacion.map((c) => (
                                    <li key={c.clave}>
                                        <strong>{c.cambio === "empeora" ? "Empeora" : c.cambio === "mejora" ? "Mejora" : c.cambio === "nueva" ? "Nueva" : "Ya no se probó"}</strong>
                                        {": "}
                                        {textoClave(c.clave, nombre)} · {c.antes ? (ESTADO_TEXTO[c.antes] ?? c.antes) : "—"} → {c.despues ? (ESTADO_TEXTO[c.despues] ?? c.despues) : "—"}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </section>

            {/* ─── madrugada ─── */}
            <section aria-labelledby="pm-prog" className="space-y-2">
                <h3 id="pm-prog" className="font-semibold">
                    Tarea de madrugada
                </h3>
                <div className="flex items-center gap-2">
                    <input id="pm-prog-caja" type="checkbox" checked={programada.activada} onChange={(e) => cambiarProgramada(e.target.checked)} />
                    <label htmlFor="pm-prog-caja">Probar todo de madrugada (entre las 2 y las 5, hora local)</label>
                </div>
                <p className="text-muted-foreground">
                    Viene apagada. Solo corre si se sabe que no hay una ronda abierta del banco de llamadas; eso solo se sabe en la Mac,
                    así que en las demás neuronas no correrá aunque la enciendas.
                    {programada.ultimaTanda !== null && ` Última tanda: ${fecha(programada.ultimaTanda)}.`}
                </p>
            </section>
        </div>
    );
}

function Campo({ id, etiqueta, children }: { id: string; etiqueta: string; children: React.ReactNode }) {
    return (
        <div className="space-y-1">
            <label htmlFor={id} className="block text-xs font-medium">
                {etiqueta}
            </label>
            {children}
        </div>
    );
}

function textoClave(clave: string, nombre: (id: string) => string): string {
    const [par, carril, relevo, carga] = clave.split("|");
    if (!par?.includes(">") || !carril || !carga) return clave;
    const [o, d] = par.split(">");
    // INT1221 · el hueco del relevo puede llevar una cadena («b>c»).
    const cadena = relevo && relevo !== "-" ? relevo.split(">").map((x) => `${nombre(x)} → `).join("") : "";
    return `${nombre(o)} → ${cadena}${nombre(d)} (${carril}, ${carga})`;
}

/** Mapa SVG sencillo: un nodo por salto y el carril de cada tramo, tal como vino en el resultado. */
export function MapaRuta({ registro, nombre }: { registro: RegistroPrueba; nombre: (id: string) => string }) {
    const tramos = registro.tramos ?? [];
    if (tramos.length === 0) {
        const etiqueta = `Ruta de ${nombre(registro.origen)} a ${nombre(registro.destino)}: sin medir (el resultado no trajo los saltos)`;
        return (
            <svg role="img" aria-label={etiqueta} viewBox="0 0 320 60" className="h-16 w-full max-w-md">
                <circle cx="30" cy="30" r="8" className="fill-primary" />
                <circle cx="290" cy="30" r="8" className="fill-primary" />
                <line x1="40" y1="30" x2="280" y2="30" stroke="currentColor" strokeDasharray="4 4" />
                <text x="160" y="22" textAnchor="middle" fontSize="10" fill="currentColor">
                    ruta sin medir
                </text>
                <text x="30" y="54" textAnchor="middle" fontSize="10" fill="currentColor">
                    {nombre(registro.origen)}
                </text>
                <text x="290" y="54" textAnchor="middle" fontSize="10" fill="currentColor">
                    {nombre(registro.destino)}
                </text>
            </svg>
        );
    }
    const nodos = [tramos[0].de, ...tramos.map((t) => t.a)];
    const paso = 260 / Math.max(1, nodos.length - 1);
    const x = (i: number) => 30 + i * paso;
    const textoTramo = (t: (typeof tramos)[number]) => (t.fuente === "propio" ? t.carril : `${t.carril} (${t.fuente})`);
    const etiqueta = `Ruta: ${nodos.map((n, i) => (i === 0 ? nombre(n) : ` —${textoTramo(tramos[i - 1])}→ ${nombre(n)}`)).join("")}`;
    return (
        <svg role="img" aria-label={etiqueta} viewBox="0 0 320 60" className="h-16 w-full max-w-md">
            {tramos.map((t, i) => (
                <g key={`t${i}`}>
                    <line x1={x(i) + 8} y1={30} x2={x(i + 1) - 8} y2={30} stroke="currentColor" strokeDasharray={t.fuente === "propio" ? undefined : "4 4"} />
                    <text x={(x(i) + x(i + 1)) / 2} y={22} textAnchor="middle" fontSize="9" fill="currentColor">
                        {textoTramo(t)}
                    </text>
                </g>
            ))}
            {nodos.map((n, i) => (
                <g key={`n${i}`}>
                    <circle cx={x(i)} cy={30} r={8} className="fill-primary" />
                    <text x={x(i)} y={54} textAnchor="middle" fontSize="10" fill="currentColor">
                        {nombre(n)}
                    </text>
                </g>
            ))}
        </svg>
    );
}
