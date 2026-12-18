# Plan: RSCode + Archify en StarSeed OS (IDE1217P)

> **Fecha:** 2026-12-18 · **Estado:** Plan honesto para revisión de Maggasukha.
> **Petición original (17-12):** Instalar RSCode (VS Code reescrito en Rust, Apache-2.0) como IDE profesional de MetaGenesis y Archify (habilidad de agentes, Apache-2.0/MIT) para diagramas interactivos en Biblioteca y mapas de MetaGenesis. Ambos preinstalados en la Biblioteca.

---

## 1. RSCode — Qué es y qué NO es

| Aspecto | Detalle |
|---|---|
| **Repositorio** | `rokartur/rscode` — 12.8k ★, 754 forks, 175k+ commits |
| **Licencia** | Apache-2.0 (derivado de VS Code MIT, `NOTICE.txt` incluido) |
| **Qué hace** | Workbench, editor y servicios de VS Code 1.151.0 en Rust (GPUI). Extensiones corren sin cambios en el *extension host* sobre **Bun**. Galería por defecto: **Open VSX**. |
| **Plataformas** | macOS (Homebrew/app firmado), Linux (AppImage/DEB/RPM/Flatpak/Snap/Nix), Windows (User Setup/WinGet/Scoop). |
| **Tamaño** | ~150-200 MB instalado (binario + runtime Bun + extensiones). |
| **Qué NO hace** | **No corre dentro de un navegador web**. Es app nativa de escritorio (GPUI → Metal/Vulkan/DX12). No hay versión WebAssembly ni WASM planificada. |
| **Ajustes/extensiones** | Importa `settings.json`, `keybindings.json`, `snippets/` y extensiones de VS Code (`.vscode/extensions` o marketplace Open VSX). |

### Integración en StarSeed OS

| Contexto | Cómo se integra |
|---|---|
| **Escritorio (macOS/Linux/Windows)** | App nativa preinstalada en la **Biblioteca** (`kind: "app"`, `payload: { route: "rscode://" }` + handler de protocolo `rscode://`). Se abre desde Genesis/OmniDock/Launcher como cualquier app del OS. |
| **Web / Android / PWA** | **No corre RSCode**. Se provee un **editor compatible con ajustes de VS Code**: Monaco-based (`@monaco-editor/react`) que lee `settings.json`/`keybindings.json` del usuario sincronizados (Supabase `user_settings.prefs.editor`). Incluye: temas, atajos, snippets, formato, lint básico. Extensiones WASM limitadas (solo las que compilen a WASM). |
| **MetaGenesis (Genesis, lienzos, Astraura, Protomolécula, Biblioteca)** | RSCode es el **IDE profesional** para editar/generar código en cualquier capa pública o privada. Se lanza con `rscode://open?path=<ruta>&line=<n>` desde botones «Editar en IDE» en: Genesis (puertas tsc/vitest/build), lienzos de creación universal (código de moléculas), Astraura (agentes/habilidades/cerebros), Protomolécula (átomos/molécules), Biblioteca (paquetes instalados). |

---

## 2. Archify — Qué es y qué NO es

| Aspecto | Detalle |
|---|---|
| **Repositorio** | `tt-a1i/archify` — 112k ★, 7.7k forks, 3.3k commits |
| **Licencia** | Apache-2.0 + MIT histórica (`LICENSE`, `LICENSE-MIT`, `NOTICE`, `THIRD_PARTY_NOTICES.md`) |
| **Qué hace** | Convierte ideas/planes/código en **diagramas HTML interactivos** (10 tipos: arquitectura, workflow, secuencia, data flow, lifecycle, ERD, class, tree, timeline, waterfall). **Architecture Diagnosis** (ciclos de dependencia, acoplamiento, hotspots). **Story video** (1080p60 WebM/MP4). **PR walkthrough** (diff sobre diagrama). Salida: **un HTML autocontenido** (sin servidor, se abre en navegador). |
| **Instalación** | Skill para agentes (Claude Code, Codex, Cursor, opencode, GitHub Copilot, Devin). CLI: `npx -y skills@latest add https://archify.si --skill archify --skill archify-pr --agent <target> --global --copy --yes`. También DSH plugin. |
| **Tamaño** | Skill ~few MB (Node.js + renderer). HTML generado ~100 KB-2 MB según complejidad. |
| **Qué NO hace** | No es editor de diagramas WYSIWYG ni visor Mermaid genérico. No parsea Mermaid automáticamente (fuera de alcance). No hospeda diagramas (terceros deciden). |

### Integración en StarSeed OS

| Contexto | Cómo se integra |
|---|---|
| **Agentes del enjambre / MetaGenesis** | Skill **preinstalado** en la Biblioteca (`kind: "skill"`, `payload: { id: "archify", version: "3.3.5" }`). Disponible para: escritores del enjambre (opencode/xkiro/nim), directores (Astra/Hermes), revisores (AIHubMix), subagentes. Se invoca desde prompts: `Use Archify to diagram…`. |
| **Biblioteca (vista de diagramas)** | Componente `ArchifyViewer` (nuevo) que renderiza el HTML generado en `<iframe sandbox>` o `<webview>` (app nativa) / `<object>` (web). Permite: wechsel tema claro/oscuro, exportar PNG/MP4, copiar link profundo (`#focus=`, `#route=`). |
| **Mapas de MetaGenesis** | Diagramas de arquitectura del OS (enjambre, malla, neuronas, Astraura, Protomolécula) generados con Archify y versionados en `architecture/diagramas/`. Botón «Ver en Archify» en Genesis → áreas técnicas. |
| **Lienzos de creación universal / Protomolécula** | Exportar molécula/átomo como diagrama Archify (tipo `architecture` o `data-flow`) → se guarda en Biblioteca como `LibraryItem` con `kind: "archify-diagram"`. |

---

## 3. Licencias y cumplimiento

| Proyecto | Licencia | Obligaciones en StarSeed OS |
|---|---|---|
| **RSCode** | Apache-2.0 | Incluir `LICENSE.txt` + `NOTICE.txt` (MIT de Microsoft + third-party de VS Code) en la app empaquetada. No modificar marca "Visual Studio Code" (es trademark de Microsoft). RSCode ya lo hace: `NOTICE.txt` viaja en el instalador. |
| **Archify** | Apache-2.0 + MIT | Incluir ambas licencias + `NOTICE` + `THIRD_PARTY_NOTICES.md` en la Biblioteca. Skill se distribuye como código fuente (Apache-2.0), HTML generado es del usuario. |

**Acción:** Añadir `THIRD_PARTY_NOTICES.md` consolidado en `public/licenses/` y referenciarlo desde `src/lib/library/packages.ts` para RSCode y Archify.

---

## 4. Qué NO se puede (limitaciones reales)

| Limitación | Por qué | Workaround en el plan |
|---|---|---|
| **RSCode no corre en web/Android** | GPUI requiere Metal/Vulkan/DX12 nativo; no hay backend WASM. | Editor Monaco en web/Android que **sincroniza ajustes** (`settings.json`, `keybindings.json`, snippets) desde Supabase. Extensiones WASM solo las que existan compiladas a WASM. |
| **RSCode no incluye marketplace Microsoft** | Licencia VS Code prohíbe redistribuir el marketplace propietario. | Galería por defecto **Open VSX** (comunitario, 30k+ extensiones). Usuario puede añadir galerías privadas. |
| **Archify no edita diagramas a mano** | Es generador desde código/descripción, no editor visual. | Usuario edita el JSON IR o el prompt → regenera. El HTML resultante se puede adaptar a mano (es código). |
| **Archify no parsea Mermaid automático** | Fuera de alcance declarado. | Si hace falta, convertir Mermaid → Archify IR con subagente (tarea separada). |
| **Tamaño de RSCode (~200 MB)** | No cabe en `node_modules` ni en build de Next.js. | Se distribuye **fuera del repo**: instalador descargado desde GitHub Releases / `rscode.app` / Homebrew / paquete nativo. La Biblioteca solo guarda la **ficha** (`kind: "app"`, `comingSoon: false` en desktop, `true` en web con mensaje «Instala la app nativa»). |
| **Binarios nativos por plataforma** | macOS ARM64/x64, Linux ARM64/x64, Windows x64/ARM64. | La ficha en Biblioteca detecta `navigator.userAgent` / `tauri` / `electron` y ofrece el instalador correcto. |

---

## 5. Arquitectura de integración (resumen técnico)

```
┌─────────────────────────────────────────────────────────────────┐
│                      StarSeed OS (Next.js 15)                   │
├─────────────────────────────────────────────────────────────────┤
│  Biblioteca (src/lib/library/packages.ts)                       │
│  ├── RSCode (kind: "app")                                       │
│  │   ├── desktop: payload.route = "rscode://" (handler nativo) │
│  │   ├── web:     comingSoon = true, mensaje + editor Monaco   │
│  │   └── ficha:  licencia Apache-2.0, NOTICE, tamaño ~200 MB   │
│  │                                                                │
│  ├── Archify (kind: "skill")                                    │
│  │   ├── agentes: preinstalado en opencode/claude-code/etc.    │
│  │   ├── Biblioteca: componente ArchifyViewer (iframe sandbox) │
│  │   └── MetaGenesis: diagramas versionados en architecture/   │
│  └── Editor Monaco (web fallback para RSCode)                   │
│      └── lee user_settings.prefs.editor (Supabase sync)         │
├─────────────────────────────────────────────────────────────────┤
│  Genesis / OmniDock / App Launcher                              │
│  ├── RSCode: DockItemConfig { id: "rscode", path: "rscode://" }│
│  ├── Archify: no app, skill → visible en catálogo de skills    │
│  └── Editor Monaco: ruta /editor (monaco) para web/Android     │
├─────────────────────────────────────────────────────────────────┤
│  Lienzos / Astraura / Protomolécula / Biblioteca               │
│  ├── Botón «Editar en IDE» → rscode://open?path=...            │
│  ├── Botón «Diagramar con Archify» → genera HTML → ArchifyViewer│
│  └── Protocolo rscode:// registrado en app nativa (Tauri/Electron│
│      wrapper o app nativa RSCode directa)                       │
└─────────────────────────────────────────────────────────────────┘
```

---

## 6. Próximos pasos (cola de seguimiento)

Ver `starseed_memory_root/olas/cola-ide-rscode-archify-1217.json` para tareas pequeñas (≤3 archivos, ≤120 líneas, con tests).