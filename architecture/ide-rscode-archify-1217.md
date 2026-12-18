# SOP — RSCode y Archify en StarSeed OS (IDE1217P)

> **Fecha:** 2026-12-18 · **Estado:** plan honesto para aprobación de Maggasukha.
> Petición: instalar RSCode (VS Code en Rust) como IDE profesional de MetaGenesis y Archify (diagramas interactivos) como habilidad de agentes y vista en Biblioteca/Mapas. Ambos preinstalados en la Biblioteca.

---

## 1. Qué es cada herramienta

| | RSCode | Archify |
|---|---|---|
| **Repo** | `rokartur/rscode` | `tt-a1i/archify` |
| **Licencia** | Apache-2.0 | Apache-2.0 |
| **Qué hace** | VS Code reescrito en Rust: apps nativas macOS/Linux/Windows, usa ajustes y extensiones de VS Code | Habilidad de agente: convierte ideas/planes/código en diagramas HTML interactivos |
| **Tamaño aprox.** | ~80-120 MB por binario (Rust, sin Electron) | ~2-5 MB (WASM/JS puro, genera HTML) |
| **Dónde corre** | **Solo nativo** (no hay versión web) | **Navegador y nativo** (genera HTML/JS autónomo) |
| **Integración VS Code** | Compatible: `settings.json`, `keybindings.json`, extensiones `.vsix` | N/A |

---

## 2. Plan honesto de integración

### 2.1 RSCode — IDE nativo de escritorio

**En escritorio (macOS/Linux/Windows):**
- RSCode se distribuye como app nativa firmada (`.app`, `.AppImage`, `.exe`).
- StarSeed OS **no lo incrusta**: lo detecta, lo ofrece en la Biblioteca como paquete `tool`/`externo` con `externalUrl` al release de GitHub, y lo lanza vía `native-access.ts` (Adenda 99c) cuando el usuario pulsa «Abrir RSCode».
- El OS pasa la workspace actual (carpeta del proyecto/cerebro) como argumento CLI: `rscode /ruta/al/cerebro`.
- Los ajustes de VS Code del usuario (`settings.json`, `keybindings.json`, extensiones) se respetan porque RSCode los lee de las mismas rutas (`~/Library/Application Support/Code/User/` en macOS, `~/.config/Code/User/` en Linux, `%APPDATA%\Code\User\` en Windows).
- **Honestidad:** RSCode **no corre en el navegador**. En web/Android el OS ofrece un editor compatible con ajustes VS Code (Monaco Editor + `vscode-keybindings` + sincronización de `settings.json` vía Supabase) — eso es **otro paquete** (`app-monaco-editor`), no RSCode.

**En la Biblioteca (`src/lib/library/packages.ts`):**
- Paquete `kind: "tool"` o `"externo"` (según si hay binario descargable directo o solo enlace a GitHub).
- `payload: { externalUrl: "https://github.com/rokartur/rscode/releases", cliArgs: ["--workspace", "{cerebroPath}"] }`.
- Marcado `featured: true` en la categoría "Desarrollo".
- Versión: se consulta `releases/latest` de GitHub en `/api/library/actualizaciones`.

**En el dock / catálogo de apps (`src/components/dashboard/apps/app-catalog.ts`, `src/components/layout/dock-config.ts`):**
- Item `id: "rscode"` con `open: { primary: "external", allowed: ["external"], href: "https://github.com/rokartur/rscode/releases" }` (escritorio) y `route: "/editor"` (web, abre el editor Monaco).
- Icono lucide: `Code` o `Terminal`.
- Acento: `purple` (categoría sistema/desarrollo).

### 2.2 Archify — Habilidad de agentes y vista de diagramas

**Como skill de Aurora/Astraura (paquete `function`):**
- Se registra en `starseed.library.functions.v1` con `skillId: "archify"`.
- El agente (Aurora, Astraura 1.58, cualquier agente de la Biblioteca) puede invocarlo pasando: `{ tipo: "mermaid" | "plantuml" | "d2" | "graphviz", contenido: string, opciones?: { tema, direccion } }`.
- Devuelve HTML autónomo (string) que el OS renderiza en un `<iframe sandbox>` o panel dedicado.
- En la Biblioteca: paquete `kind: "function"`, `payload: { skillId: "archify", route: "/library?tool=archify" }`.

**Como vista en la Biblioteca (`/library`):**
- Pestaña/herramienta «Diagramas» que usa Archify para renderizar diagramas guardados (`.archify.json` o bloques mermaid/d2 en notas).
- Permite editar el fuente y ver la vista previa en vivo.
- Exporta a HTML standalone, SVG, PNG (via `html2canvas`), o copia el código mermaid/d2.

**En MetaGenesis (Genesis, mapas de arquitectura):**
- Los documentos de arquitectura (`architecture/*.md`) pueden incrustar diagramas Archify via bloques de código ````archify```` que el renderizador del OS convierte a HTML interactivo.
- El Chat Director y los informes de síntesis pueden generar diagramas bajo demanda.

**En la Biblioteca (`src/lib/library/packages.ts`):**
- Paquete `kind: "function"`, `name: "Archify · Diagramas interactivos"`, `icon: "GitBranch"`, `tags: ["skill", "aurora", "diagramas", "mermaid", "d2"]`.
- `payload: { skillId: "archify", route: "/library?tool=archify" }`.
- `free: true`, `featured: true`.

---

## 3. Qué NO se puede (límites honestos)

| Límite | Detalle |
|---|---|
| **RSCode en web** | No existe build WASM/WebAssembly de RSCode. No se puede «correr RSCode en el navegador». La alternativa honesta es Monaco Editor con keybindings/settings VS Code. |
| **Extensiones VS Code en RSCode** | RSCode soporta extensiones `.vsix` pero **no todas** funcionan: las que usan APIs de Electron/Node nativas (p.ej. `vscode-languageclient`, debuggers nativos) fallan. Solo extensiones puras WASM/JS o con binario Rust portado. |
| **Firma/notarización en macOS** | RSCode no está notarizado por Apple por defecto. El usuario verá «no se puede abrir porque no está firmado» → hay que dar clic derecho → Abrir, o `xattr -d com.apple.quarantine`. El OS **no puede saltarse esto**; solo avisar en la ficha de la Biblioteca. |
| **Actualizaciones automáticas** | RSCode no tiene auto-update integrado (no es Electron). El OS puede comprobar `releases/latest` en GitHub y notificar, pero la instalación manual sigue siendo del usuario. |
| **Archify offline** | Archify genera HTML/JS que funciona offline **si** no usa CDN para fuentes/iconos. La versión del OS debe empaquetar assets (fuentes, mermaid.js, d2.js) localmente. |
| **Permisos de archivo** | RSCode lanzado desde el OS (PWA) no tiene acceso al FS nativo salvo que el OS sea app nativa (Tauri/Electron) o use File System Access API (solo Chrome/Edge, directorio elegido por usuario). |

---

## 4. Licencias y cumplimiento

- **RSCode**: Apache-2.0 → compatible con StarSeed OS (MIT/Apache-2.0). Se puede redistribuir el binario si se incluye la licencia.
- **Archify**: Apache-2.0 → mismo.
- **Dependencias de Archify** (mermaid, d2, plantuml, graphviz-wasm): todas MIT/Apache-2.0/BSD.
- **Acción**: añadir `NOTICE` y `LICENSE` de ambas herramientas en `src/lib/library/licenses/` y referenciarlas en los paquetes.

---

## 5. Archivos a tocar (≤ 3 por tarea, ≤ 120 líneas por escritura)

| Archivo | Qué cambia | Tarea |
|---|---|---|
| `src/lib/library/packages.ts` | Añade paquetes `tool-rscode`, `function-archify`, `app-monaco-editor` (editor web) | 1 |
| `src/components/dashboard/apps/app-catalog.ts` | Añade apps `rscode` (externo) y `monaco-editor` (route `/editor`) | 2 |
| `src/components/layout/dock-config.ts` | Añade `DockIconKey: 'Code'`, presets `rscode` y `monaco-editor` | 3 |
| `src/lib/agents/skills/archify.ts` (nuevo) | Skill puro: `generateDiagram(input) → HTML` | 4 |
| `src/components/library/tools/archify-panel.tsx` (nuevo) | UI de diagramas en Biblioteca | 5 |
| `src/app/(app)/editor/page.tsx` (nuevo) | Editor Monaco compatible VS Code (web) | 6 |
| `src/lib/onboarding/onboarding.ts` | Nada (no toca onboarding) | — |

---

## 6. Verificación (puertas)

- `bash scripts/enjambre/tsc-turno.sh` → 0 errores
- `npx vitest run src/lib/library/__tests__/packages.test.ts` (tests de paquetes)
- `npx vitest run src/lib/agents/skills/__tests__/archify.test.ts` (skill Archify)
- `npx vitest run src/components/library/tools/__tests__/archify-panel.test.tsx` (UI)
- `npx vitest run src/app/(app)/editor/__tests__/editor.test.tsx` (editor web)

---

## 7. Estado

**Pendiente de aprobación de Maggasukha.** Una vez aprobado, se crea la cola `cola-ide-rscode-archify-1217.json` con tareas pequeñas (ver archivo separado).