"use client";

/**
 * LAB1220G · sección «Capas y pruebas» de MetaGenesis (tema «Red y nodos»). El tema ya tiene sus 5 secciones, así que
 * las pruebas de la malla van como subpestaña de la sección de capas de red (`value="capas-red"` de siempre).
 * `?pestana=pruebas` (o `pruebas-malla`, o `?sub=pruebas`) abre directamente en «Pruebas».
 */

import { useState } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PanelCapasRed } from "@/components/mando/panel-capas-red";
import { PanelPruebasMalla } from "@/components/mando/panel-pruebas-malla";

type Sub = "capas" | "pruebas";

function subDeLaDireccion(): Sub {
    if (typeof window === "undefined") return "capas";
    const q = new URLSearchParams(window.location.search);
    const p = (q.get("pestana") ?? "").toLowerCase();
    return p === "pruebas" || p === "pruebas-malla" || q.get("sub") === "pruebas" ? "pruebas" : "capas";
}

export function CapasYPruebasRed({ inicial }: { inicial?: Sub }) {
    const [sub, setSub] = useState<Sub>(() => inicial ?? subDeLaDireccion());
    return (
        <Tabs value={sub} onValueChange={(v) => setSub(v as Sub)} className="space-y-4">
            <TabsList aria-label="Capas de red y pruebas de la malla">
                <TabsTrigger value="capas">Capas</TabsTrigger>
                <TabsTrigger value="pruebas">Pruebas</TabsTrigger>
            </TabsList>
            <TabsContent value="capas">
                <PanelCapasRed />
            </TabsContent>
            <TabsContent value="pruebas">
                <PanelPruebasMalla />
            </TabsContent>
        </Tabs>
    );
}
