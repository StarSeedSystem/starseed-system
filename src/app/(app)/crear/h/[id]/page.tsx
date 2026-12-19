"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AlertCircle, Lock, Package, ExternalLink, Loader2 } from "lucide-react";
import { resolverHerramientaCompartida, type HerramientaResuelta } from "@/lib/creacion/compartir";

export const dynamic = "force-dynamic";

function EstadoCarga() {
    return (
        <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4 text-white/60">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
            <p className="text-sm">Cargando herramienta…</p>
        </div>
    );
}

function EstadoNoEncontrada() {
    return (
        <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-6 text-center px-4">
            <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                <Package className="w-8 h-8 text-white/40" />
            </div>
            <div>
                <h2 className="text-xl font-semibold text-white">Herramienta no encontrada</h2>
                <p className="text-sm text-white/50 mt-1">Esta herramienta no existe o no está disponible en la Biblioteca.</p>
            </div>
            <Link href="/crear" className="cursor-pointer">
                <Button variant="outline" className="gap-2"><ExternalLink className="w-4 h-4" /> Volver al Centro de Creación</Button>
            </Link>
        </div>
    );
}

function EstadoPrivada({ onIrABiblioteca }: { onIrABiblioteca: () => void }) {
    return (
        <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-6 text-center px-4">
            <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                <Lock className="w-8 h-8 text-amber-400" />
            </div>
            <div>
                <h2 className="text-xl font-semibold text-white">Herramienta privada</h2>
                <p className="text-sm text-white/50 mt-1 max-w-md">Esta herramienta es privada y solo su propietario puede abrirla. Si eres el autor, instálala desde la Biblioteca para acceder a ella.</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
                <Button onClick={onIrABiblioteca} className="cursor-pointer gap-2 bg-amber-500/20 border-amber-400/30 text-amber-200 hover:bg-amber-500/30"><Package className="w-4 h-4" /> Ir a la Biblioteca</Button>
                <Link href="/crear" className="cursor-pointer"><Button variant="outline" className="gap-2"><ExternalLink className="w-4 h-4" /> Volver al Centro de Creación</Button></Link>
            </div>
        </div>
    );
}

function EstadoError({ mensaje }: { mensaje: string }) {
    return (
        <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-6 text-center px-4">
            <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center"><AlertCircle className="w-8 h-8 text-red-400" /></div>
            <div><h2 className="text-xl font-semibold text-white">No se pudo abrir la herramienta</h2><p className="text-sm text-white/50 mt-1 max-w-md">{mensaje}</p></div>
            <Link href="/crear" className="cursor-pointer"><Button variant="outline" className="gap-2"><ExternalLink className="w-4 h-4" /> Volver al Centro de Creación</Button></Link>
        </div>
    );
}

function Redireccionando({ paquete }: { paquete: HerramientaResuelta["paquete"] }) {
    const router = useRouter();
    useEffect(() => { if (paquete) router.push((paquete.payload?.ruta as string) ?? "/crear"); }, [paquete, router]);
    return (
        <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4 text-white/60">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-400" /><p className="text-sm">Abriendo <span className="font-medium">{paquete?.name}</span>…</p>
        </div>
    );
}

export default function HerramientaCompartidaPage() {
    const params = useParams();
    const router = useRouter();
    const id = Array.isArray(params.id) ? params.id[0] : params.id;
    const [estado, setEstado] = useState<HerramientaResuelta | null>(null);
    const [cargando, setCargando] = useState(true);

    useEffect(() => {
        if (!id) { setEstado({ encontrada: false, acceso: "denegado", mensaje: "ID de herramienta inválido." }); setCargando(false); return; }
        let montado = true;
        resolverHerramientaCompartida(id).then((r) => {
            if (!montado) return; setEstado(r); setCargando(false);
            if (r.acceso === "concedido" && r.paquete) router.push((r.paquete.payload?.ruta as string) ?? "/crear");
        }).catch(() => { if (!montado) return; setEstado({ encontrada: false, acceso: "denegado", mensaje: "Error al comprobar la herramienta." }); setCargando(false); });
        return () => { montado = false; };
    }, [id, router]);

    if (cargando) return <EstadoCarga />;
    if (!estado) return <EstadoError mensaje="Error desconocido." />;
    if (!estado.encontrada) return <EstadoNoEncontrada />;
    if (estado.acceso === "denegado") return <EstadoPrivada onIrABiblioteca={() => router.push("/biblioteca")} />;
    return <Redireccionando paquete={estado.paquete} />;
}
