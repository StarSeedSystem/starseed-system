# SOP — IDE profesional (RSCode) y diagramas (Archify) en StarSeed OS (IDE1217P)

> **Fecha:** 2026-12-17 · **Estado:** plan honesto para la integración completa.
> Los datos de la Biblioteca ya están en `config/repos-libreria-1217.json` y `src/lib/library/repos-1217.ts` (tanda 1217).
> Este documento define **cómo** se integran en el OS: superficies, cableado, limitaciones reales.

---

## 1 · Qué se pide y qué se entrega

| Repositorio | Qué es | Licencia | Qué se integra en StarSeed OS |
|-------------|--------|----------|-------------------------------|
| **rokartur/rscode** | VS Code reescrito en Rust + Tauri. Apps nativas macOS/Linux/Windows. Usa ajustes y extensiones de VS Code. | Apache-2.0 | **App nativa de escritorio** que se lanza desde StarSeed (OmniDock, App Launcher, Biblioteca). En web/Android: **editor compatible con settings de VS Code** (Monaco/CodeMirror + sync de `settings.json`), NO RSCode. |
| **tt-a1i/archify** | Habilidad de agente (Python) que convierte ideas/planes/código en diagramas HTML interactivos (C4, secuencia, flujo, despliegue). | Apache-2.0 | **Skill preinstalada** de Aurora/enjambre + **vista de diagramas** en Biblioteca y mapas de MetaGenesis. Corre en Python local (skill) y genera HTML que se renderiza en el OS. |

---

## 2 · RSCode — integración honesta

### 2.1 Qué SÍ hace RSCode
- Corre **nativamente** en macOS (Apple Silicon/Intel), Linux (AppImage/.deb/.rpm), Windows (MSI).
- Usa **configuración y extensiones de VS Code** (`~/.config/Code/User/settings.json`, `~/.vscode/extensions`).
- LSP, Git, terminal integrada, depuración, marketplace compatible.
- Binario único (~60–90 MB según plataforma), sin dependencias de nube.

### 2.2 Qué NO hace RSCode (y no se le va a pedir)
- **No corre dentro de un navegador** (ni PWA, ni WebAssembly, ni iframe). Es Tauri + Rust, no WASM.
- No sirve como editor embebido en `/editor` o `/genesis`.
- No reemplaza a Monaco/CodeMirror en la web.

### 2.3 Cómo se integra en StarSeed OS

| Superficie | Qué aparece | Cómo se lanza |
|------------|-------------|---------------|
| **OmniDock** (dock inferior) | Ícono `Code` → «IDE · RSCode» | `window.open('starseed://rscode')` → protocolo personalizado que el daemon de la Mac resuelve a `open -a RSCode` |
| **App Launcher / Catálogo** | `StarseedApp` con `open: { primary: 'protocol', protocol: 'starseed-rscode' }` | Igual |
| **Biblioteca** (`/library`) | Ficha `lib-rokartur-rscode` (ya existe, `preinstalar: "siempre"`, `corre_aqui: false`) | Botón «Abrir RSCode» → protocolo `starseed://rscode` |
| **Genesis** (`/genesis`) | Tarjeta en sección «Infra / IDE» | Enlace a ficha de Biblioteca + botón «Abrir» |
| **MetaGenesis** (mapas) | Nodo «IDE profesional» vinculado a la ficha | Solo referencia |

**Protocolo `starseed://rscode`**: se registra en la Mac vía `scripts/puente/instalar-servicios.sh` (plist launchd + handler). En Linux/Windows, el instalador del OS registra el handler. En web/Android: **no hace nada** (la ficha muestra «Solo escritorio» y sugiere el editor web).

### 2.4 Editor web/Android compatible con settings de VS Code
- Componente nuevo: `src/components/ide/vscode-compat-editor.tsx` (Monaco o CodeMirror).
- Lee `settings.json` del usuario (sync vía Supabase `user_settings.prefs.vscodeSettings`).
- Aplica: `tabSize`, `insertSpaces`, `fontSize`, `fontFamily`, `theme`, `wordWrap`, `minimap`, keybindings básicos.
- **No** carga extensiones ni LSP completo (eso es RSCode nativo).
- Se usa en: `/editor`, `/genesis` (pestaña código), cualquier textarea «código» del OS.

---

## 3 · Archify — integración honesta

### 3.1 Qué SÍ hace Archify
- **Skill de agente** (Python 3.10+): `archify --input "texto" --type c4 --output diagrama.html`.
- Genera **HTML interactivo standalone** (Mermaid.js + CSS embebido, sin servidor).
- Tipos: C4 (contexto/contenedor/componente/código), secuencia, flujo, despliegue.
- Se ejecuta en local (skill), en el contenedor del enjambre, o en la nube (GitHub Actions).
- Licencia Apache-2.0, ~2 MB código + dependencias Mermaid.

### 3.2 Qué NO hace Archify
- No es un servidor ni un daemon. No tiene API HTTP propia.
- No renderiza en tiempo real dentro del chat (genera archivo HTML → se abre en pestaña/iframe).
- No sustituye a Mermaid live editor ni a plantillas de diagramas del OS.

### 3.3 Cómo se integra en StarSeed OS

| Superficie | Qué aparece | Cómo se usa |
|------------|-------------|-------------|
| **Skill de Aurora** (`src/ai/astraura/skills.ts`) | `archify` en capacidades, toggle en panel Astraura 1.58 | Aurora llama `python -m archify …` → devuelve HTML → lo muestra en modal/iframe |
| **Skill del enjambre** | Disponible para cualquier agente escritor | `starseed-sub razonar "genera diagrama C4 de…"` → usa Archify |
| **Biblioteca** (`/library`) | Ficha `lib-tt-a1i-archify` (ya existe, `preinstalar: "siempre"`, `corre_aqui: true`, `claude: "skill"`) | Botón «Probar Archify» → abre modal con input → genera y muestra HTML |
| **Mapas de MetaGenesis** (`/genesis`, `/red-mesh`, `/cerebro`) | Botón «Diagrama» en cada mapa → genera vista Archify del mapa actual | Llama skill → renderiza HTML en panel lateral |
| **Genesis** (`/genesis`) | Pestaña «Diagramas» con historial de generaciones | Lista de HTMLs generados, se pueden reabrir |

**Cableado del skill**:
- Registro en `src/ai/astraura/skills.ts` → `capabilities.archify = true`.
- Panel Astraura 1.58 (`astraura-158-panel.tsx` → pestaña Habilidades) toggle real.
- Ejecución: `python3 -m archify` (requiere `archify` instalado en `PATH` del contenedor/Mac).
- En la Mac: `pipx install archify` o `pip install --user archify` (lo hace `scripts/puente/instalar-servicios.sh`).
- En contenedores nube: `Dockerfile` añade `RUN pip install archify`.

---

## 4 · Licencias y tamaño

| | RSCode | Archify |
|---|--------|---------|
| **Licencia** | Apache-2.0 | Apache-2.0 |
| **Tamaño binario/instalado** | ~60–90 MB (macOS), ~80 MB (Linux AppImage), ~100 MB (Windows MSI) | ~2 MB (código) + ~5 MB deps (Mermaid, Jinja2, click) |
| **Dependencias runtime** | Tauri (WebView2 en Windows, WebKitGTK en Linux, WebView en macOS) — ya vienen en el OS | Python 3.10+ (ya en la Mac y contenedores) |
| **Red** | Ninguna (opcional: marketplace de extensiones) | Ninguna (genera HTML local) |
| **Preinstalado en Biblioteca** | Sí (`preinstalar: "siempre"`, `corre_aqui: false`) | Sí (`preinstalar: "siempre"`, `corre_aqui: true`) |

---

## 5 · Qué NO se hace en esta ola (límites honestos)

1. **RSCode no corre en la web**. No se intenta compilar a WASM ni empaquetar como PWA. El editor web es un componente aparte (Monaco/CodeMirror) que *lee* settings de VS Code.
2. **Archify no es un servicio HTTP**. No se expone `/api/archify`. Se ejecuta como CLI/skill y devuelve HTML.
3. **No se sincronizan extensiones VS Code ↔ RSCode automáticamente**. El usuario gestiona sus extensiones en RSCode; los settings sí se syncan vía Supabase.
4. **No se compila RSCode desde fuente en el OS**. Se distribuyen binarios oficiales (GitHub Releases). El instalador del OS los descarga y registra el handler `starseed://rscode`.
5. **No se modifica el código de RSCode ni Archify**. Son dependencias externas (Apache-2.0). Cualquier parche va *upstream*.

---

## 6 · Archivos a crear/modificar (resumen)

### Nuevos (≤ 3 archivos por tarea, ≤ 120 líneas cada uno)
1. `src/components/ide/vscode-compat-editor.tsx` — editor web compatible con settings VS Code.
2. `src/lib/ide/rscode-protocol.ts` — registro/handler del protocolo `starseed://rscode`.
3. `src/ai/astraura/skills.ts` — añadir capacidad `archify` (toggle real).
4. `src/components/library/archify-modal.tsx` — modal «Probar Archify» en ficha de Biblioteca.
5. `src/components/genesis/diagramas-tab.tsx` — pestaña Diagramas en Genesis.
6. `src/components/meta-genesis/archify-map-view.tsx` — vista Archify en mapas de MetaGenesis.
7. `src/app/api/ide/rscode/route.ts` — endpoint que devuelve info de instalación RSCode (versión, descarga).
8. `scripts/puente/instalar-rscode.sh` — instalador Mac/Linux/Windows (descarga binario, registra handler).
9. `config/archify-skill.json` — manifiesto del skill para Aurora/enjambre.

### Modificaciones
1. `src/components/layout/dock-config.ts` — añadir `DockItemConfig` para RSCode.
2. `src/components/dashboard/apps/app-catalog.ts` — añadir `StarseedApp` para RSCode.
3. `src/lib/dock/dock-defaults.ts` — subir `DOCK_DEFAULTS_VERSION`, añadir id a `DOCK_DEFAULT_ON_IDS`.
4. `src/components/astraura/s158/habilidades-tab.tsx` — toggle `archify` (ya existe la pestaña, solo añadir la fila).
5. `src/lib/library/packages.ts` — ya tiene las fichas (tanda 1217), no tocar.

---

## 7 · Verificación (puertas)

- `bash scripts/enjambre/tsc-turno.sh` — 0 errores.
- `npx vitest run src/components/ide/__tests__/vscode-compat-editor.test.tsx`
- `npx vitest run src/lib/ide/__tests__/rscode-protocol.test.ts`
- `npx vitest run src/ai/astraura/__tests__/skills-archify.test.ts`
- `npx vitest run src/components/library/__tests__/archify-modal.test.tsx`
- `npx vitest run src/components/genesis/__tests__/diagramas-tab.test.tsx`
- `npx vitest run src/components/meta-genesis/__tests__/archify-map-view.test.tsx`

**No `next build`** con el enjambre vivo (regla del área).

---

## 8 · Estado de la tanda 1217 (Biblioteca) — ya hecho

- `config/repos-libreria-1217.json` ✓
- `src/lib/library/repos-1217.ts` ✓
- `src/lib/library/__tests__/repos-libreria-1217.test.ts` ✓
- Fichas `lib-rokartur-rscode` e `lib-tt-a1i-archify` con `preinstalar: "siempre"` ✓

Este SOP cubre **la integración en el OS** (IDE1217P), no la siembra en Biblioteca (ya hecha).