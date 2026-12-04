// src/lib/library/repos-externos-1020.ts
"use client";

import catalog from "../../../config/repos-libreria-1020.json";
import { LibraryPackage, LibraryRepo, PackageKind } from "./packages";

/**
 * Mapea una entrada del catálogo a un LibraryPackage.
 */
function mapEntryToPackage(entry: {
  id: string;
  repo: string;
  nombre: string;
  kind: string;
  canal: string;
  licencia: string;
  area: string[];
  que_es: string;
  aviso?: string;
  skillId?: string;
  assets?: string[];
}): LibraryPackage {
  const [owner] = entry.repo.split("/");
  const description = entry.aviso
    ? `${entry.que_es} — ${entry.aviso}`
    : entry.que_es;
  let icon: string;
  switch (entry.kind) {
    case "app":
      icon = "AppWindow";
      break;
    case "ai-source":
      icon = "BrainCircuit";
      break;
    case "function":
      icon = "Boxes";
      break;
    default:
      icon = "Package";
  }
  const kindSeguro: PackageKind =
    entry.kind === "app" || entry.kind === "ai-source" || entry.kind === "function"
      ? entry.kind
      : "app";
  const tags = [
    ...entry.area,
    entry.canal,
    entry.licencia ? "lic" : undefined,
  ].filter(Boolean) as string[];
  return {
    id: entry.id,
    kind: kindSeguro,
    name: entry.nombre,
    description,
    icon,
    tags,
    version: "1.0.0",
    author: owner,
    sourceRepoId: "starseed-biblioteca-externa",
    free: true,
    comingSoon: true,
    payload: {
      externalUrl: `https://github.com/${entry.repo}`,
      githubRepo: entry.repo,
      canal: entry.canal,
      area: entry.area,
      licencia: entry.licencia,
      assets: entry.assets ?? false,
      ...(entry.skillId ? { skillId: entry.skillId } : {}),
    },
  };
}

export const REPO_EXTERNOS_1020: LibraryRepo = {
  id: "starseed-biblioteca-externa",
  name: "Biblioteca externa",
  builtin: true,
  packages: (catalog.paquetes as typeof catalog.paquetes).map(mapEntryToPackage),
};