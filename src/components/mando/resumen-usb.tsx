"use client";

/** USV1223B · actividad, uso y capacidades de la USB StarSeed Viva dentro del medidor «Almacenamiento». */
import { useEffect, useState } from "react";
import Link from "next/link";
import { hace } from "@/lib/almacenes/almacenes-cuenta";
import { bytesLegibles } from "@/lib/nativa/almacenes-cliente";
import { enlaceUsb, nombreDe, type EstadoUsb } from "@/lib/usb-viva/tipos";

const CADA_MS = 60_000;
const RESULTADO: Record<string, string> = { bien: "al día", sigue: "a medias, sigue sola", "falló": "por revisar" };

export function ResumenUsb() {
    const [e, setE] = useState<EstadoUsb | null>(null);
    useEffect(() => {
        let vivo = true;
        const leer = async () => {
            try {
                const r = await fetch("/api/mando/usb-viva", { cache: "no-store" });
                if (r.ok && vivo) setE((await r.json()) as EstadoUsb);
            } catch {
                /* se queda lo último leído */
            }
        };
        void leer();
        const id = window.setInterval(() => { if (!document.hidden) void leer(); }, CADA_MS);
        return () => { vivo = false; window.clearInterval(id); };
    }, []);

    const ahora = Date.now();
    const enlace = "text-cyan-200 underline underline-offset-2 hover:text-cyan-100";
    return (
        <div className="mt-2 space-y-2 border-t border-white/10 pt-2 text-[11px] leading-snug text-white/65" data-testid="resumen-usb">
            <Link href={enlaceUsb()} className={enlace}>Ver y abrir sus archivos</Link>
            {e?.conocida ? (
                <>
                    <div>
                        <p className="font-semibold text-white/80">Actividad</p>
                        <p>{e.haciendo ? `Ahora copia: ${e.haciendo}` : e.conectada ? "En reposo: copia cada media hora" : `Desconectada, vista ${hace(e.ultimaConexionMs, ahora)}`}</p>
                        <ul>{e.trabajos.slice(0, 4).map((t) => <li key={t.id} title={t.detalle}>{t.nombre}: {RESULTADO[t.resultado] ?? t.resultado}, {hace(t.t, ahora)}</li>)}</ul>
                        {e.aperturas.length > 0 ? (
                            <p>Últimos abiertos: {e.aperturas.slice(0, 3).map((a, i) => <span key={a.ruta}>{i ? ", " : ""}<Link href={enlaceUsb(a.ruta)} className={enlace}>{nombreDe(a.ruta)}</Link></span>)}</p>
                        ) : null}
                    </div>
                    <div>
                        <p className="font-semibold text-white/80">Uso</p>
                        <ul>
                            {e.volumenes.map((v) => <li key={v.clave}>{v.nombre}: {v.libreGb} GB libres de {v.totalGb}</li>)}
                            {e.carpetas.filter((c) => c.bytes !== null).map((c) => (
                                <li key={c.ruta}><Link href={enlaceUsb(c.ruta)} className={enlace}>{nombreDe(c.ruta)}</Link>: {bytesLegibles(c.bytes ?? 0)}, {(c.archivos ?? 0).toLocaleString("es")} archivos</li>
                            ))}
                        </ul>
                    </div>
                    <div>
                        <p className="font-semibold text-white/80">Capacidades</p>
                        <ul>
                            {e.cifrada ? <li>Respaldos cifrados; la Mac los abre sola</li> : null}
                            <li>Archivos accesibles desde cualquier neurona con acceso a MetaGenesis</li>
                            {e.modelos.length > 0 ? <li>{e.modelos.length} modelos de IA locales</li> : null}
                        </ul>
                    </div>
                </>
            ) : null}
        </div>
    );
}
