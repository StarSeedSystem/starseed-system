// ═══════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Repo builtin externo 1020 (Ola 1020)
// Convierte config/repos-libreria-1020.json (14 repos verificados) en un repo
// builtin: cada ficha guarda su upstream y su canal para que available-updates
// autobúsque releases/tags/commits por payload.externalUrl. Nada se descarga ni
// se ejecuta; por eso todas llevan comingSoon:true. Módulo PURO (sin node:*):
// lo consume el bundle de cliente de packages.ts.
// Contrato: architecture/repos-libreria-1020.md §5.
// ═══════════════════════════════════════════════════════════════════════════

import type { LibraryPackage, LibraryRepo, PackageKind } from "./packages";
import repos1020 from "../../../config/repos-libreria-1020.json" with { type: "json" };

interface Entrada1020 {
  id: string;
  repo: string;
  nombre: string;
  kind: string;
  canal: "releases" | "tags" | "commits";
  licencia: string;
  area: string[];
  que_es: string;
  aviso?: string;
  skillId?: string;
  assets?: string[];
}

const catalogo = repos1020 as { paquetes: Entrada1020[] };

function kindSeguro(kind: string): PackageKind {
  return kind === "app" || kind === "ai-source" || kind === "function" ? kind : "app";
}

function iconoDeKind(kind: string): string {
  if (kind === "app") return "AppWindow";
  if (kind === "ai-source") return "BrainCircuit";
  if (kind === "function") return "Boxes";
  return "Package";
}

function autorDe(repo: string): string {
  return repo.split("/")[0] ?? repo;
}

function payloadDe(e: Entrada1020): Record<string, unknown> {
  return {
    externalUrl: `https://github.com/${e.repo}`,
    githubRepo: e.repo,
    canal: e.canal,
    area: e.area,
    licencia: e.licencia,
    assets: e.assets ?? false,
    ...(e.skillId ? { skillId: e.skillId } : {}),
  };
}

function paqueteDe(e: Entrada1020): LibraryPackage {
  return {
    id: e.id,
    kind: kindSeguro(e.kind),
    name: e.nombre,
    description: e.que_es + (e.aviso ? ` — ${e.aviso}` : ""),
    icon: iconoDeKind(e.kind),
    tags: [...e.area, e.canal, e.licencia ? "lic" : ""].filter(Boolean),
    version: "1.0.0",
    author: autorDe(e.repo),
    sourceRepoId: "starseed-biblioteca-externa",
    free: true,
    comingSoon: true,
    payload: payloadDe(e),
  };
}

// ── Mapa de las 14 entradas de la tanda 1020 ──

export const REPO_EXTERNOS_1020: LibraryRepo = {
  id: "starseed-biblioteca-externa",
  name: "Biblioteca externa",
  builtin: true,
  packages: catalogo.paquetes.map(paqueteDe),
};
