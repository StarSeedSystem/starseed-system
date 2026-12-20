"use client";

/**
 * Pestaña «Tabla» de Genesis › Pruebas (1218b): registrar, filtrar, anotar, aprobar y exportar. «Aprobar funcionamiento»
 * solo se ofrece con sesión de dueño (`puedeAprobar`); la API vuelve a comprobarlo y es la que manda.
 */

import { useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import type { EstadoPrueba, Prueba } from "@/lib/pruebas/tabla-pruebas-servidor";

export type Rapido = "todas" | "completadas" | "pendientes" | "fallidas" | "aprobadas" | "con-notas";
export type Columna = "titulo" | "tipo" | "area" | "plataforma" | "version" | "estado" | "aprobacion" | "notas" | "fecha";
export interface Filtro { rapido?: Rapido; texto?: string; avanzado?: Partial<Record<"tipo" | "area" | "plataforma" | "version" | "estado", string>> }

const COLUMNAS: readonly Columna[] = ["titulo", "tipo", "area", "plataforma", "version", "estado", "aprobacion", "notas", "fecha"];
const ETIQUETA: Record<Columna, string> = { titulo: "prueba", tipo: "tipo", area: "área", plataforma: "plataforma", version: "versión", estado: "estado", aprobacion: "aprobación", notas: "notas", fecha: "fecha" };
const RAPIDOS: readonly Rapido[] = ["todas", "completadas", "pendientes", "fallidas", "aprobadas", "con-notas"];
const HECHA: readonly EstadoPrueba[] = ["superada", "fallida"];

const clave = (p: Prueba, c: Columna): string =>
    c === "aprobacion" ? (p.aprobacion ? p.aprobacion.t : "") : c === "notas" ? String(p.notas.length).padStart(4, "0") : p[c];

export function filtrarPruebas(lista: readonly Prueba[], f: Filtro): Prueba[] {
    const q = (f.texto ?? "").trim().toLowerCase();
    return lista.filter((p) => {
        const r = f.rapido ?? "todas";
        if (r === "completadas" && !HECHA.includes(p.estado)) return false;
        if (r === "pendientes" && !(p.estado === "pendiente" || p.estado === "en-curso")) return false;
        if (r === "fallidas" && p.estado !== "fallida") return false;
        if (r === "aprobadas" && !p.aprobacion) return false;
        if (r === "con-notas" && p.notas.length === 0) return false;
        for (const [k, v] of Object.entries(f.avanzado ?? {})) if (v && p[k as keyof typeof p] !== v) return false;
        return !q || [p.titulo, p.area, p.version, ...p.notas, ...p.observacionesFuturas].join(" ").toLowerCase().includes(q);
    });
}

export function ordenarPruebas(lista: readonly Prueba[], col: Columna, dir: "asc" | "desc"): Prueba[] {
    const s = dir === "asc" ? 1 : -1;
    return [...lista].sort((a, b) => s * clave(a, col).localeCompare(clave(b, col)));
}

/** CSV con comillas escapadas; una celda que empieza como fórmula se neutraliza con «'». */
export function aCsv(lista: readonly Prueba[]): string {
    const celda = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const fila = (p: Prueba) => [p.titulo, p.tipo, p.area, p.plataforma, p.version, p.estado, p.aprobacion ? `aprobada ${p.aprobacion.t}` : "sin aprobar", p.notas.join(" | "), p.fecha].map(celda).join(",");
    return [COLUMNAS.map((c) => ETIQUETA[c]).join(","), ...lista.map(fila)].join("\n");
}

const URL_TABLA = "/api/mando/pruebas/tabla";
const SELECT = "h-8 cursor-pointer rounded-md border border-white/15 bg-white/5 px-2 text-xs text-white/90";

export function TablaPruebas({ puedeAprobar, inicial, abierta }: { puedeAprobar: boolean; inicial?: Prueba[]; abierta?: string }) {
    const [lista, setLista] = useState<Prueba[]>(inicial ?? []);
    const [aviso, setAviso] = useState<string | null>(null);
    const [filtro, setFiltro] = useState<Filtro>({ rapido: "todas" });
    const [orden, setOrden] = useState<{ col: Columna; dir: "asc" | "desc" }>({ col: "fecha", dir: "desc" });
    const [sel, setSel] = useState<string | null>(abierta ?? null);
    const [nota, setNota] = useState("");
    const [nueva, setNueva] = useState<string | null>(null);

    const enviar = useCallback(async (cuerpo: Record<string, unknown>) => {
        const r = await fetch(URL_TABLA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        setAviso(r.ok ? null : j.error ?? `No se pudo (HTTP ${r.status}).`);
        const t = await fetch(URL_TABLA, { cache: "no-store" });
        if (t.ok) setLista(((await t.json()) as { pruebas: Prueba[] }).pruebas);
    }, []);
    useEffect(() => {
        if (inicial) return;
        void fetch(URL_TABLA, { cache: "no-store" })
            .then(async (r) => (r.ok ? setLista(((await r.json()) as { pruebas: Prueba[] }).pruebas) : setAviso(`No pude leer la tabla (HTTP ${r.status}).`)))
            .catch(() => setAviso("No pude leer la tabla."));
    }, [inicial]);

    const vista = useMemo(() => ordenarPruebas(filtrarPruebas(lista, filtro), orden.col, orden.dir), [lista, filtro, orden]);
    const detalle = lista.find((p) => p.id === sel) ?? null;
    const opciones = (k: "tipo" | "plataforma" | "estado") => [...new Set(lista.map((p) => p[k]))].sort();
    const avanzado = (k: "tipo" | "plataforma" | "estado") => (
        <select aria-label={`Filtrar por ${k}`} className={SELECT} value={filtro.avanzado?.[k] ?? ""} onChange={(e) => setFiltro({ ...filtro, avanzado: { ...filtro.avanzado, [k]: e.target.value } })}>
            <option value="">{k}: todos</option>
            {opciones(k).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
    );
    const exportar = () => {
        const url = URL.createObjectURL(new Blob([aCsv(vista)], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url; a.download = "pruebas.csv"; a.click();
        URL.revokeObjectURL(url);
    };
    const cuenta = (e: EstadoPrueba) => lista.filter((p) => p.estado === e).length;
    const registrar = () => {
        const t = (nueva ?? "").trim();
        if (!t) return;
        const prueba = { id: `pr-${Date.now().toString(36)}`, titulo: t, tipo: "manual", area: "general", plataforma: "todas", version: "sin versión", estado: "pendiente", resultado: "pendiente", aprobacion: null, notas: [], observacionesFuturas: [], evidencia: [], registradaPor: "dueño" };
        void enviar({ tipo: "registrar", prueba }).then(() => setNueva(null));
    };

    return (
        <div className="min-w-0 space-y-3" data-testid="tabla-pruebas">
            <p className="text-xs text-white/70" data-testid="resumen-tabla">
                {lista.length} pruebas · {cuenta("superada")} superadas · {cuenta("fallida")} fallidas · {cuenta("pendiente") + cuenta("en-curso")} pendientes · {lista.filter((p) => p.aprobacion).length} aprobadas
            </p>
            {aviso ? <p role="alert" className="text-xs text-rose-200">{aviso}</p> : null}
            <div className="flex flex-wrap items-center gap-1.5">
                {RAPIDOS.map((r) => (
                    <Button key={r} size="sm" variant={filtro.rapido === r ? "default" : "outline"} className="h-8 cursor-pointer text-xs" aria-pressed={filtro.rapido === r} onClick={() => setFiltro({ ...filtro, rapido: r })}>{r.replace("-", " ")}</Button>
                ))}
                <input aria-label="Buscar pruebas" placeholder="Buscar…" className={`${SELECT} w-40`} value={filtro.texto ?? ""} onChange={(e) => setFiltro({ ...filtro, texto: e.target.value })} />
                {avanzado("estado")}{avanzado("tipo")}{avanzado("plataforma")}
                <Button size="sm" variant="outline" className="ml-auto h-8 cursor-pointer text-xs" onClick={() => setNueva(nueva === null ? "" : null)}>Registrar prueba</Button>
                <Button size="sm" variant="outline" className="h-8 cursor-pointer text-xs" onClick={exportar}>Exportar CSV</Button>
            </div>
            {nueva !== null ? (
                <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); registrar(); }}>
                    <input aria-label="Título de la prueba" className={`${SELECT} min-w-0 flex-1`} value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder="Qué se prueba" />
                    <Button size="sm" type="submit" className="h-8 cursor-pointer text-xs">Guardar</Button>
                </form>
            ) : null}
            <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-white/90">
                    <thead><tr>{COLUMNAS.map((c) => (
                        <th key={c} scope="col" aria-sort={orden.col === c ? (orden.dir === "asc" ? "ascending" : "descending") : "none"} className="p-1.5">
                            <button type="button" className="cursor-pointer font-semibold" onClick={() => setOrden({ col: c, dir: orden.col === c && orden.dir === "asc" ? "desc" : "asc" })}>{ETIQUETA[c]}</button>
                        </th>))}</tr></thead>
                    <tbody>{vista.map((p) => (
                        <tr key={p.id} tabIndex={0} className="cursor-pointer border-t border-white/10 hover:bg-white/5" onClick={() => setSel(p.id)} onKeyDown={(e) => e.key === "Enter" && setSel(p.id)}>
                            <td className="p-1.5">{p.titulo}</td><td>{p.tipo}</td><td>{p.area}</td><td>{p.plataforma}</td><td>{p.version}</td><td>{p.estado}</td>
                            <td>{p.aprobacion ? "aprobada" : "sin aprobar"}</td><td>{p.notas.length}</td><td>{p.fecha.slice(0, 10)}</td>
                        </tr>))}</tbody>
                </table>
                {vista.length === 0 ? <p className="p-2 text-xs text-white/55">Ninguna prueba coincide.</p> : null}
            </div>
            {detalle ? (
                <aside aria-label="Detalle de la prueba" className="space-y-2 rounded-lg border border-white/15 bg-white/5 p-3 text-xs" data-testid="cajon-prueba">
                    <div className="flex items-center gap-2"><strong className="min-w-0 flex-1 break-words">{detalle.titulo}</strong><Button size="sm" variant="ghost" className="h-7 cursor-pointer" onClick={() => setSel(null)}>Cerrar</Button></div>
                    <ul className="list-disc pl-4">{detalle.notas.map((n, i) => <li key={i} className="break-words">{n}</li>)}</ul>
                    {detalle.observacionesFuturas.length ? <p className="break-words text-white/70">Para pruebas futuras: {detalle.observacionesFuturas.join(" · ")}</p> : null}
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (nota.trim()) void enviar({ tipo: "anotar", id: detalle.id, nota: nota.trim() }).then(() => setNota("")); }}>
                        <input aria-label="Nueva nota" className={`${SELECT} min-w-0 flex-1`} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota u observación" />
                        <Button size="sm" type="submit" className="h-8 cursor-pointer text-xs">Anotar</Button>
                    </form>
                    {puedeAprobar && !detalle.aprobacion ? <Button size="sm" className="h-8 cursor-pointer text-xs" onClick={() => void enviar({ tipo: "aprobar", id: detalle.id })}>Aprobar funcionamiento</Button> : null}
                </aside>
            ) : null}
        </div>
    );
}
