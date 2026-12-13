# Contrato MGX1212A · Canales de MetaGenesis como espacios de trabajo completos

> Cada canal (Principal, General, Audiovisual y diseño, Contactos y difusión) es un **espacio de trabajo completo**: chat, carpetas/archivos abribles con visores de la Biblioteca (`src/components/library/*`), metadatos de sincronía (Mac, Maggabox, Drive, A1, Servidor StarSeed), memorias por prioridad (soul/ego/memory del `starseed_memory_root/` + directores/agentes), y en Principal: explorador IDE (árbol, búsqueda, visor, git status, edición solo por tarea enjambre o commit-seguro). Fases: 1) leer y abrir; 2) editar tras aprobación.

---

## 1. Principio general

MetaGenesis facilita el trabajo de los canales. Cada canal expone:
- **Chat** sincronizado (Telegram, Hermes, Genesis, A1).
- **Árbol carpetas/archivos** con visores/editores Biblioteca.
- **Metadatos sincronía**: medio, estado (sincronizado/montado/índice/solo-pesado/pendiente), enlace.
- **Memorias prioridad**: `soul/` > `ego/` > `memory/` > `skills/style/dream` > `accounts/tasks/logs` > `directores-agentes`.
- **Explorador IDE** (solo Principal): árbol repo, búsqueda GitNexus, visor resaltado, `git status`, edición **solo** vía tarea enjambre o `commit-seguro`.
- **Fases**: 1) leer/abrir; 2) editar (tras tarea aprobada).

---

## 2. Árbol por canal

### 2.1 Principal — Dirección, listas, memorias directores, código repo
```
Principal/
├── chat/
├── carpetas/
│   ├── direccion/ (protocolos/, decisiones/, ordenes/)
│   ├── listas/ (olas/, agentes/, puertas/)
│   ├── memorias-directores/ (A1/, A2/, … con soul/ego/memory/)
│   └── codigo-repo/ (arbol/, buscador/, visor/, git-status/, edicion/)
```
Archivos clave: `starseed_memory_root/`, `architecture/`, `src/lib/mando/`, `src/components/mando/`, `scripts/puente/`, `scripts/enjambre/`.

### 2.2 General — Avisos, imaginación, informes
```
General/
├── chat/
├── carpetas/
│   ├── avisos/
│   ├── imaginacion/ (bocetos/, conceptos/)
│   └── informes/ (sintesis-diaria/ SIN1116 9 formatos, olas/, retrospectivas/)
```
Visores: `library-page.tsx`, `library-explorer.tsx`, `entity-library-panel.tsx`.

### 2.3 Audiovisual y diseño — ETAPAS_PRODUCCION 00–09 + capa «Producción StarSeed» + espejo Drive + arsenal
```
Audiovisual y diseño/
├── chat/
├── carpetas/
│   ├── produccion-starseed/ (capas-personales.ts:19-39)
│   │   ├── peliculas|explicativos|redes|identidad|alcance|banco-ideas/
│   │   │   └── <caso>/ (00-ficha.md … 09-publicacion/)
│   ├── drive-espejo/ (Pláticas y videos/Producción StarSeed/)
│   └── arsenal-audiovisual/ (17 repos: Lemo-Opuscar, Manim, pixelfx, Video-ShotCraft, OpenScreen, etc. — architecture/arsenal-audiovisual-1205.md)
```
Visor: `CapaProduccionView` (`capa-produccion-view.tsx`) — árbol, breadcrumbs, preview con badges sincronía, botones Lienzo Universal, Pizarras, Protomolécula, Poligenesis, Canal Diseño, Google Drive.
API: `/api/library/produccion` (`carpeta`, `archivo`, `raw`, `indice`).
Servidor real: `produccion-capa-servidor.ts` fusiona Mac, Maggabox (`~/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed`), Drive montado, manifiesto (`~/.starseed/produccion/manifiesto-produccion-starseed.json`).
Metadatos (`MetadatosCapaProduccion`): `ubicaciones[]` (medio+estado+enlace+detalle), `mediosEnlace[]` (P2P Multiantena, Malla Mesh, Internet), permisos, versión.

### 2.4 Contactos y difusión — Listas, fichas, mensajes por aprobar; datos personales solo en almacén privado
```
Contactos y difusión/
├── chat/
├── carpetas/
│   ├── listas/ (telegram/, email/, redes/)
│   ├── fichas/ (<contacto>.md, indice.json)
│   ├── mensajes-por-aprobar/ (pendientes/, aprobados/, rechazados/)
│   └── almacen-privado/ (solo director + A1; teléfonos, emails, direcciones)
```
**Regla**: datos personales **nunca** en fichas públicas ni mensajes por aprobar.

---

## 3. Apertura con visores de la Biblioteca

| Tipo | Visor | Ejemplo |
|------|-------|---------|
| Carpeta producción | `CapaProduccionView` | `/library?capa=produccion-starseed&ruta=...` |
| Markdown/JSON/texto | Preview modal (`library-item.tsx`) | `/api/library/produccion?accion=archivo&ruta=...` |
| Imagen/Vídeo/Audio | Preview modal (img/video/audio) | `/api/library/produccion?accion=raw&ruta=...` |
| Google Doc (.gdoc) | Preview + enlace + crudo | `/api/library/produccion?accion=archivo&ruta=...` |
| Código (TS/TSX) | Visor resaltado (Principal) | `/library?capa=codigo-repo&ruta=src/lib/...` |

**Siempre visible**: badges medio (Maggabox ✓, Drive ✓, Mac montado, A1 índice, Servidor ✓), botón "Abrir en Google Drive", capas/enlace (P2P, Mesh, Internet), permisos, herramientas StarSeed.

---

## 4. Memorias por prioridad

```
starseed_memory_root/
├── soul/ (principios.md, identidad.md, constitucion/)
├── ego/ (relevo.md, tarea-actual.md, foco.md)
├── memory/ (state.md, architecture.md, roadmap.md, glossary.md)
├── skills/ style/ dream/ accounts/ tasks/ logs/
└── directores-agentes/ (A1/, A2/, Hermes/, Codex/, … con soul/ego/memory/)
```
Al abrir un canal, se carga el paquete correspondiente al rol.

---

## 5. Explorador IDE (solo Principal/codigo-repo)

```
codigo-repo/
├── arbol/ (src/, architecture/, memory/, scripts/, .github/)
├── buscador/ (gitnexus context|impact|query|detect-changes)
├── visor/ (resaltado TSX/TS/MD/JSON, diff, metadatos)
├── git-status/ (modificado, staged, sin-rastrear)
└── edicion/ (SOLO tarea enjambre ≤3 arch ≤120 lin c/u, o commit-seguro)
```
Reglas: worktree aislado → `tsc` (`bash scripts/enjambre/tsc-turno.sh`) → `vitest` (archivo/carpeta) → revisión → aprobación → integración (orchestrador merge ff). `next build` **nunca** con enjambre vivo. Hecho = visible en Genesis (`localhost:9002/genesis`).

---

## 6. Fases de entrega

**Fase 1 — Leer y abrir** (solo lectura): chat, árbol, visores, metadatos sincronía, memorias, explorador código. **Sin escritura**.

**Fase 2 — Editar** (tras aprobación): tarea en Diseñador de olas (Genesis → Procesos) con `id`, `ola`, `titulo`, `archivos` (≤3), `depende`, `prompt` (módulo puro ≤120 lin). Puertas: `tsc` → `vitest` → revisión → aprobación (si `aprobacion: true`) → integración. Notificar: `starseed-puente integrada <id> [--sha <sha>]`.

---

## 7. Referencias a archivos existentes

| Concepto | Archivo real |
|----------|--------------|
| ETAPAS_PRODUCCION 00–09 | `src/lib/library/capas-personales.ts:28-39` |
| CATEGORIAS_PRODUCCION | `src/lib/library/capas-personales.ts:19-26` |
| CapaProduccionView | `src/components/library/capa-produccion-view.tsx` |
| API producción | `src/app/api/library/produccion/route.ts` |
| Servidor real capa | `src/lib/library/produccion-capa-servidor.ts` |
| Tipos sincronía | `src/lib/library/produccion-capa-servidor.ts:14-37` |
| Biblioteca store | `src/lib/library/store.ts` |
| Memoria root | `starseed_memory_root/` (`index.md`) |
| Canales dirección | `metagenesis.md:1056-1075` |
| Arsenal audiovisual | `architecture/arsenal-audiovisual-1205.md` |
| GitNexus | `metagenesis.md:850-870` |
| Commit-seguro | `scripts/puente/commit-seguro.py` |
| Orquestador | `scripts/enjambre/starseed-enjambre.py` |
| Genesis UI | `src/app/(app)/genesis/`, `src/components/mando/` |

---

## 8. Reglas de oro

1. Canal = espacio completo (chat + carpetas + memorias + código si Principal).
2. Apertura in situ con visores `src/components/library/*`; metadatos sincronía siempre visibles.
3. Datos personales solo en `almacen-privado/` (Contactos y difusión).
4. Edición código solo por tarea enjambre o `commit-seguro`; worktree aislado; puertas obligatorias.
5. Fase 1 (leer) siempre antes de Fase 2 (editar).
6. Hecho = visible en Genesis de la Mac.
7. Rutas citadas son reales; no se inventan endpoints.
8. Español llano, «Genesis/MetaGenesis», nunca «Mando».
9. Sin `node:*` en cliente; servidor en `/api` o archivos solo servidor.
10. Tests sin red, disco real, Telegram, Hermes, Supabase.