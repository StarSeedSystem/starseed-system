"use client";

import { useCallback, useState } from "react";
import { QuickPublisher } from "@/components/creation/quick-publisher";
import { LienzoComposer } from "@/components/creation/lienzo-composer";
import { SocialCrosspost } from "@/components/creation/social-crosspost";
import {
    parseDestParam,
    type CreationDest,
    CREATION_DESTS,
    tagsForDest,
    defaultTagFor,
    PUBLISH_SECTIONS,
} from "@/components/creation/creation-config";
import { DestSelector, TagSelector, type OwnEntityOption } from "@/components/creation/creation-fields";
import { Loader2, Send, Sparkles, Layers, Megaphone, Eye, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PestanaPublicacionProps {
    initialDest?: CreationDest;
    initialArea?: "politica" | "educacion" | "cultura";
}

const AREA_DESTS: Record<"politica" | "educacion" | "cultura", CreationDest[]> = {
    politica: ["politica", "perfil", "propia"],
    educacion: ["educacion", "perfil", "propia"],
    cultura: ["cultura", "perfil", "propia"],
};

const AREA_LABELS: Record<"politica" | "educacion" | "cultura", string> = {
    politica: "Política",
    educacion: "Educación",
    cultura: "Cultura",
};

const AREA_ICONS: Record<"politica" | "educacion" | "cultura", LucideIcon> = {
    politica: Sparkles,
    educacion: Layers,
    cultura: Megaphone,
};

const AREA_ACCENTS: Record<"politica" | "educacion" | "cultura", string> = {
    politica: "border-sky-500/50 text-sky-300",
    educacion: "border-amber-500/50 text-amber-300",
    cultura: "border-fuchsia-500/50 text-fuchsia-300",
};

export function PestanaPublicacion({ initialDest, initialArea = "politica" }: PestanaPublicacionProps) {
    const [activeArea, setActiveArea] = useState<"politica" | "educacion" | "cultura">(initialArea);
    const [dest, setDest] = useState<CreationDest>(initialDest ?? initialArea);
    const [tags, setTags] = useState<string[]>([defaultTagFor(initialDest ?? initialArea)]);
    const [own, setOwn] = useState<OwnEntityOption | null>(null);
    const [mode, setMode] = useState<"rapida" | "lienzo">("rapida");
    const [preview, setPreview] = useState<string>("");

    const areaDestOptions = AREA_DESTS[activeArea];

    const changeArea = useCallback((area: "politica" | "educacion" | "cultura") => {
        setActiveArea(area);
        const newDest = areaDestOptions[0] ?? area;
        setDest(newDest);
        setTags([defaultTagFor(newDest)]);
        setOwn(null);
    }, []);

    const changeDest = useCallback((d: CreationDest) => {
        setDest(d);
        setTags((prev) => (prev.length === 0 ? [defaultTagFor(d)] : prev));
    }, []);

    const composePreview = useCallback(() => {
        const areaLabel = AREA_LABELS[activeArea];
        const destDef = CREATION_DESTS.find((d) => d.id === dest);
        const destLabel = destDef?.label ?? dest;
        const tagLabels = tags.map((t) => tagsForDest(dest).find((td) => td.id === t)?.label ?? t).join(", ");
        return `Publicando en: ${areaLabel} → ${destLabel}\nEtiquetas: ${tagLabels}\nModo: ${mode === "lienzo" ? "Lienzo Universal (bloques)" : "Publicación rápida"}`;
    }, [activeArea, dest, tags, mode]);

    return (
        <div className="mx-auto w-full max-w-6xl space-y-6">
            <header className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-bold font-headline flex items-center gap-2">
                    <span className="inline-flex w-8 h-8 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 items-center justify-center">
                        <Send className="w-4 h-4 text-emerald-300" />
                    </span>
                    Publicación
                </h2>
                <p className="text-sm text-white/45">
                    Publica por área (política, educación, cultura) con destino y etiquetas.
                </p>
            </header>

            <nav className="flex flex-wrap gap-2" role="tablist" aria-label="Área de publicación">
                {(["politica", "educacion", "cultura"] as const).map((area) => {
                    const Icon = AREA_ICONS[area];
                    const active = activeArea === area;
                    return (
                        <button
                            key={area}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            aria-controls={`panel-${area}`}
                            onClick={() => changeArea(area)}
                            className={cn(
                                "inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2 text-sm font-medium transition-all duration-200 cursor-pointer",
                                active
                                    ? cn("bg-white/[0.06] ring-1", AREA_ACCENTS[area])
                                    : "border-white/10 bg-white/[0.02] text-white/50 hover:bg-white/[0.05] hover:text-white/80",
                            )}
                        >
                            <Icon className="w-4 h-4" />
                            {AREA_LABELS[area]}
                        </button>
                    );
                })}
            </nav>

            <div className="grid gap-5 lg:grid-cols-4">
                <div className="lg:col-span-1 space-y-4">
                    <div className="rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-4 space-y-4">
                        <div className="flex items-center gap-2 text-white/70">
                            <Sparkles className="w-4 h-4 text-emerald-300" />
                            <h4 className="text-xs font-semibold uppercase tracking-wider">Destino</h4>
                        </div>
                        <DestSelector
                            value={dest}
                            onChange={changeDest}
                            dests={areaDestOptions}
                            ownValue={own}
                            onOwnChange={setOwn}
                        />
                    </div>

                    <div className="rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-4 space-y-4">
                        <div className="flex items-center gap-2 text-white/70">
                            <Megaphone className="w-4 h-4 text-emerald-300" />
                            <h4 className="text-xs font-semibold uppercase tracking-wider">Modo</h4>
                        </div>
                        <div role="radiogroup" aria-label="Modo de publicación" className="flex flex-wrap gap-1.5">
                            <button
                                type="button"
                                role="radio"
                                aria-checked={mode === "rapida"}
                                onClick={() => setMode("rapida")}
                                className={cn(
                                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all duration-150 cursor-pointer",
                                    mode === "rapida"
                                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.12)]"
                                        : "border-white/10 bg-white/[0.03] text-white/55 hover:bg-white/[0.07] hover:text-white/85",
                                )}
                            >
                                <Send className="w-3.5 h-3.5" />
                                Rápida
                            </button>
                            <button
                                type="button"
                                role="radio"
                                aria-checked={mode === "lienzo"}
                                onClick={() => setMode("lienzo")}
                                className={cn(
                                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all duration-150 cursor-pointer",
                                    mode === "lienzo"
                                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.12)]"
                                        : "border-white/10 bg-white/[0.03] text-white/55 hover:bg-white/[0.07] hover:text-white/85",
                                )}
                            >
                                <Layers className="w-3.5 h-3.5" />
                                Lienzo
                            </button>
                        </div>
                    </div>

                    <div className="rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-4 space-y-4">
                        <div className="flex items-center gap-2 text-white/70">
                            <Eye className="w-4 h-4 text-emerald-300" />
                            <h4 className="text-xs font-semibold uppercase tracking-wider">Vista previa</h4>
                        </div>
                        <pre className="whitespace-pre-wrap rounded-xl border border-white/10 bg-black/30 p-3 text-xs text-white/70 font-mono max-h-40 overflow-auto">
                            {composePreview()}
                        </pre>
                    </div>
                </div>

                <div className="lg:col-span-3 space-y-4">
                    {mode === "rapida" ? (
                        <QuickPublisher
                            initialDest={dest}
                        />
                    ) : (
                        <LienzoComposer
                            initialDest={dest}
                        />
                    )}

                    <div className="rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-4 space-y-3">
                        <div className="flex items-center gap-2 text-white/70">
                            <Megaphone className="w-4 h-4 text-emerald-300" />
                            <h4 className="text-xs font-semibold uppercase tracking-wider">Etiquetas de la publicación</h4>
                        </div>
                        <TagSelector dest={dest} value={tags} onChange={setTags} />
                    </div>

                    <SocialCrosspost
                        getText={() => composePreview()}
                        getImageUrl={() => undefined}
                    />
                </div>
            </div>
        </div>
    );
}