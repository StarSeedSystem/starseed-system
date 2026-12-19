# Plan honesto: RSCode y Archify en StarSeed OS (IDE1217P)

> **Fecha:** 2026-12-19 · **Estado:** borrador para revisión de Maggasukha.
> Objetivo: integrar **RSCode** (VS Code reescrito en Rust, app nativa) y **Archify** (diagramas interactivos HTML) en el IDE de MetaGenesis, Genesis, lienzos, Astraura, Protomolécula y Biblioteca.

---

## 1 · Qué son (fuentes)

| | RSCode | Archify |
|---|---|---|
| **Repo** | https://github.com/rokartur/rscode | https://github.com/tt-a1i/archify |
| **Licencia** | Apache-2.0 | Apache-2.0 |
| **Qué es** | VS Code reconstruido en Rust; apps de escritorio macOS/Linux/Windows; usa ajustes y extensiones de VS Code | Habilidad de agente: convierte ideas/planes/código en diagramas interactivos HTML |
| **Tamaño** | ~150 MB (binario + dependencias por plataforma) | ~2 MB (WASM + JS runtime) |
| **Ejecuta en** | **Solo escritorio nativo** (no corre en navegador) | Navegador (WASM), Node, Deno, cualquier runtime JS |
| **Estado** | Alpha activa, builds nocturnos | Estable, usado en producción |

---

## 2 · Integración honesta: qué SÍ y qué NO

### 2.1 RSCode — IDE profesional de MetaGenesis

| Contexto | Cómo se integra | Qué NO se hace |
|---|---|---|
| **Escritorio (macOS/Linux/Windows)** | App nativa preinstalada en la **Biblioteca** del OS. Se abre desde StarSeed (Genesis, lienzos, Astraura, Protomolécula) mediante `shell.openExternal` o esquema `rscode://` hacia el repo/carpeta del proyecto. | **No corre dentro de la web**. No hay versión WASM ni Electron; el binario Rust no se puede servir desde Vercel. |
| **Web / Android** | Editor compatible con **ajustes y extensiones de VS Code** (Monaco + `vscode-settings` + marketplace compatible). Ya existe en el OS: `/editor` (Monaco) se extiende para leer `.vscode/settings.json` y `extensions.json`. | No es RSCode. Es un editor web que **entiende la misma configuración**. El usuario comparte ajustes entre ambos. |
| **Preinstalado en la Biblioteca** | Entrada en el catálogo de apps (`/library`) con botón «Abrir en RSCode» (escritorio) y «Abrir en editor web» (web/Android). Metadatos: `desktopOnly: true`, `scheme: "rscode"`. | No se bundla dentro del build de Next.js (150 MB rompería el límite de Vercel y el enjambre). Se distribuye por canal propio (GitHub Releases, Homebrew, Scoop, AUR). |
| **Desde Genesis / lienzos / Astraura / Protomolécula** | Acción «Abrir en IDE» → detecta plataforma: escritorio → `rscode://open?path=…` ; web → `/editor?path=…` con ajustes sincronizados. | No se lanza un proceso hijo desde el servidor. Es navegación del lado del cliente. |

### 2.2 Archify — Diagramas en Biblioteca y MetaGenesis

| Contexto | Cómo se integra | Qué NO se hace |
|---|---|---|
| **Habilidad preinstalada de agentes** | Skill `archify` en `src/lib/agents/skills/archify.ts`. Recibe Markdown/plan/código → devuelve HTML interactivo (WASM). Los agentes de la Biblioteca (MetaGenesis, Atlas, Cartógrafo) la invocan. | No requiere backend. Es WASM autónomo (~2 MB). No se compila en el build de Next (se carga dinámico desde CDN o `/public/archify/`). |
| **Vista de diagramas en la Biblioteca** | Componente `<ArchifyViewer>` en `/library` y `/atlas`. Renderiza el HTML generado con `iframe` sandboxed o `shadow DOM`. Permite zoom, pan, exportar PNG/SVG/PDF. | No reemplaza a Mermaid/PlantUML existentes. Es **complementario**: Archify entiende lenguaje natural y código, no solo sintaxis de diagrama. |
| **Mapas de MetaGenesis** | Los mapas (cerebros, neuronas, agentes, flujos) usan Archify para generar la vista interactiva desde la descripción en lenguaje natural del director. | No genera diagramas estáticos para incrustar en Markdown. El HTML es interactivo y vivo. |

---

## 3 · Licencias y cumplimiento

| | RSCode | Archify |
|---|---|---|
| **Licencia** | Apache-2.0 | Apache-2.0 |
| **Compatible con StarSeed OS** | Sí (MIT/Apache-2.0 en el OS) | Sí |
| **Acción requerida** | Incluir `LICENSE` de RSCode en `third-party-licenses.md` y en el instalador de la Biblioteca. | Incluir `LICENSE` de Archify en `third-party-licenses.md`. |
| **Marca** | "RSCode" es marca del proyecto upstream. Usar "RSCode (VS Code rebuilt in Rust)" en UI. | "Archify" — usar tal cual. |

---

## 4 · Tamaño y distribución

| | RSCode | Archify |
|---|---|---|
| **Binario escritorio** | ~150 MB (macOS arm64/x64, Linux x64/arm64, Windows x64) | N/A (WASM ~2 MB) |
| **En el repo StarSeed** | **NO** (git LFS prohibido por política; 150 MB rompe CI y clonado) | **SOLO** el loader WASM (~15 KB) + hash de integridad. El `.wasm` se sirve desde CDN (`unpkg.com/@tt-a1i/archify@latest/archify.wasm`) o desde `/public/archify/` en builds de escritorio. |
| **Actualizaciones** | Canal propio (GitHub Releases). La Biblioteca notifica «Nueva versión de RSCode disponible» vía `app-update` (ya existe en OS). | Evergreen desde CDN (pinned a versión en `package.json` de la skill). |

---

## 5 · Arquitectura de cableado (resumen)

```
StarSeed OS (Next.js)
├── /library (catálogo de apps)
│   ├── RSCode (desktopOnly: true, scheme: "rscode://")
│   │   └── Botón "Abrir en RSCode" → detecta plataforma → abre app nativa o fallback a /editor
│   └── Archify (skill preinstalada)
│       └── ArchifyViewer (componente reutilizable)
│
├── /editor (Monaco mejorado)
│   ├── Lee .vscode/settings.json + extensions.json
│   ├── Marketplace compatible (Open VSX)
│   └── Sincroniza ajustes con RSCode vía Supabase (settings_sync)
│
├── src/lib/agents/skills/archify.ts (skill pura, ≤120 líneas)
│   ├── input: { source: string; type: "markdown" | "code" | "plan" }
│   └── output: { html: string; wasmUrl: string }
│
├── Genesis / Lienzos / Astraura / Protomolécula
│   └── Acción "Abrir en IDE" → router abre rscode:// o /editor
│
└── Supabase (settings_sync)
    └── Tabla user_ide_settings (owner, vscode_settings_json, extensions_json, updated_at)
```

---

## 6 · Qué NO se puede (límites duros)

1. **RSCode no corre en el navegador**. No hay WASM, no hay Electron, no hay streaming de GUI. Cualquier intento de «RSCode en la web» es un editor distinto (Monaco/CodeMirror) que *lee* la config de VS Code.
2. **150 MB no entran en el build de Vercel** (límite 250 MB total, pero el enjambre y `next build` ya usan ~200 MB). RSCode se distribuye **fuera** del repo.
3. **No hay marketplace oficial de VS Code** en RSCode (licencia). Se usa **Open VSX** (compatibilidad total con extensiones `.vsix`).
4. **Archify WASM carga async** (~2 MB). Primera vista tarda ~300 ms en red buena. El componente muestra skeleton mientras carga.
5. **No hay terminal en RSCode web**. El editor web (`/editor`) no tiene terminal PTY; para eso está la app nativa.

---

## 7 · Próximos pasos (cola de seguimiento)

Ver `starseed_memory_root/olas/cola-ide-rscode-archify-1217.json` — tareas pequeñas (≤3 archivos, ≤120 líneas cada una) con pruebas.