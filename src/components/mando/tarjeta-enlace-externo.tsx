"use client";

import { useState } from "react";
import { type ReactNode } from "react";

interface Metadatos {
    url: string;
    dominio: string;
    titulo: string;
    descripcion: string;
    faviconUrl: string;
    imagenUrl: string;
}

interface Props {
    urls: string[];
    children?: ReactNode;
}

export function TarjetaEnlaceExterno({ urls, children }: Props) {
    const [metadatos, establecerMetadatos] = useState<Metadatos[]>([]);

    const cargarMetadatos = async (url: string) => {
        if (metadatos.some((m) => m.url === url)) return;
        try {
            const res = await fetch(`/api/mando/canal-preview?url=${encodeURIComponent(url)}`, {
                headers: { "User-Agent": "StarSeed/1.0" },
            });
            if (!res.ok) throw new Error("Network error");
            const datos = await res.json();
            establecerMetadatos((anterior) => [...anterior, datos]);
        } catch (error) {
            console.error(`Error al previsualizar ${url}:`, error);
        }
    };

    return (
        <div>
            {urls.map((url) => {
                const meta = metadatos.find((m) => m.url === url);
                return (
                    <div key={url} className="cursor-pointer">
                        <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 underline hover:text-blue-800"
                        >
                            {meta
                                ? (
                                    <>
                                        <img
                                            src={meta.faviconUrl}
                                            alt="favicon"
                                            className="mr-2 h-5 w-5"
                                        />
                                        <span className="font-medium">{meta.dominio}</span>
                                        <span>{meta.titulo}</span>
                                        <p className="text-sm text-white/80 line-clamp-3">{meta.descripcion}</p>
                                        {meta.imagenUrl && (
                                            <img
                                                src={meta.imagenUrl}
                                                alt="portada"
                                                className="mt-2 h-24 w-full object-cover rounded"
                                            />
                                        )}
                                    </>
                                )
                                : (
                                    <span className="text-white/60">Previsualizando…</span>
                                )}
                        </a>
                        {meta ? (
                            <div className="mt-2 text-xs text-white/50">
                                <span className="mr-2">📎</span> {url}
                            </div>
) : (
                            <span className="text-xs text-white/40">—</span>
                        )}
                    </div>
                );
            })}
            {children}
        </div>
    );
}