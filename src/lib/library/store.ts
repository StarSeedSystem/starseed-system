"use client";

import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";
import type { LibraryPackage } from "@/lib/library/packages";
import type { ProduccionStarSeed } from "@/lib/library/capas-personales";

export type LibraryItemKind = "builtin" | "store" | "project" | "public";

export interface LibraryItem {
  id: string;
  name: string;
  description: string;
  kind: LibraryItemKind;
  category: string;
  installed?: boolean;
  tags: string[];
  url?: string;
  packageData?: LibraryPackage;
  produccionData?: ProduccionStarSeed;
}

export interface LibraryStoreState {
  items: LibraryItem[];
  buscar: (query: string) => LibraryItem[];
  filtrarItems: (busqueda?: string, estado?: string, categoria?: string) => LibraryItem[];
  agregarItem: (item: LibraryItem) => void;
  eliminarItem: (id: string) => void;
  actualizarItem: (id: string, data: Partial<LibraryItem>) => void;
  limpiarItems: () => void;
}

const ESTADOS_PRODUCCION: Record<string, string> = {
  "listo": "✅ Listo",
  "en-trabajo": "🔄 En marcha",
  "en-espera": "🟡 En espera",
  "pausa": "⏸ Pausa",
  "descartado": "❌ Descartado",
};

function obtenerEstadoDisplay(estado: string): string {
  return ESTADOS_PRODUCCION[estado] || estado;
}

export const useLibraryStore = create<LibraryStoreState>()(
  devtools(
    persist(
      (set, get) => ({
        items: [],

        buscar: (query: string) => {
          const items = get().items;
          if (!query) return items;
          const q = query.toLowerCase();
          return items.filter(
            (item) =>
              item.name.toLowerCase().includes(q) ||
              item.description.toLowerCase().includes(q) ||
              item.tags.some((t) => t.toLowerCase().includes(q))
          );
        },

        filtrarItems: (busqueda: string = "", estado: string = "all", categoria: string = "all") => {
          let items = get().items;

          if (categoria !== "all") {
            items = items.filter((item) => item.category === categoria);
          }

          if (estado !== "all") {
            items = items.filter((item) => {
              if (item.kind === "project" && item.produccionData) {
                return item.produccionData.estado === estado;
              }
              return true;
            });
          }

          if (busqueda) {
            const q = busqueda.toLowerCase();
            items = items.filter(
              (item) =>
                item.name.toLowerCase().includes(q) ||
                item.description.toLowerCase().includes(q) ||
                item.tags.some((t) => t.toLowerCase().includes(q))
            );
          }

          return items;
        },

        agregarItem: (item) =>
          set((state) => ({
            items: [item, ...state.items],
          })),

        eliminarItem: (id) =>
          set((state) => ({
            items: state.items.filter((item) => item.id !== id),
          })),

        actualizarItem: (id, data) =>
          set((state) => ({
            items: state.items.map((item) =>
              item.id === id ? { ...item, ...data } : item
            ),
          })),

        limpiarItems: () => set({ items: [] }),
      }),
      { name: "starseed-library-store" }
    )
  )
);

export { obtenerEstadoDisplay };