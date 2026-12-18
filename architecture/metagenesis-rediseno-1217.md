# Plan de rediseño de MetaGenesis (MGX1217P)

> **Objetivo:** Menos ventanas y pestañas en primer plano, menús ordenados, opciones inteligentes como plugins/habilidades/conexiones/proyectos/chats/contextos/mapas. Estética coherente con patrones armónicos (φ, Fibonacci, geometría sagrada) y verificación en todos los tamaños de pantalla.

---

## 1. Diagnóstico actual

### Problemas detectados
| Área | Problema |
|------|----------|
| **Navegación principal** | 40+ pestañas en una barra, 8 grupos sin jerarquía visual clara; búsqueda útil pero no suficiente |
| **Espacio de trabajo (Canales)** | Fragmentado en 5 pestañas separadas (Archivos, Árbol, Sincronía, Editor, Generar) sin vista unificada tipo IDE |
| **Flujos** | Editor potente pero aislado; no conecta con Tareas, Agentes ni Contexto |
| **Configuración** | 7 secciones en tabs planos; "Headless" mezcla operaciones y logs |
| **Pantallas pequeñas** | Textos cortados en pestañas, menús largos sin lista accesible, dianas < 44 px en varios controles |
| **Nombres/Títulos** | Inconsistentes: "Director" vs "Directores", "Novedades de modelos" vs "Flota", "Taller del agente" vs "Áreas" |
| **Opciones inteligentes ausentes** | No hay vista de Plugins/Habilidades/Conexiones, Proyectos, Chats tipo Astraura, Contextos compartidos, Mapas de dependencias |

---

## 2. Nueva arquitectura de información

### 2.1 Estructura de primer nivel (5 familias, no 8)

```
┌─────────────────────────────────────────────────────────────────┐
│  GENESIS  (barra superior fija: búsqueda + menú hamburguesa)   │
├─────────────┬─────────────┬─────────────┬─────────────┬────────┤
│  TRABAJO    │  AGENTES    │  HERRAMIENTAS│  PROYECTOS  │ AJUSTES│
│  (pulso,    │  (flota,    │  (plugins,   │  (canales,  │ (config│
│   olas,     │   áreas,    │   skills,    │   flujos,   │  global│
│   tareas,   │   contextos,│   conexiones,│   chats,    │        │
│   commits)  │   memorias) │   mapas)     │   mapas)    │        │
└─────────────┴─────────────┴─────────────┴─────────────┴────────┘
```

### 2.2 Detalle por familia

#### **TRABAJO** — Lo que pasa ahora y lo que sale
| Subsección | Contenido | Origen actual |
|------------|-----------|---------------|
| **Pulso** | Ola activa, tareas en curso, agentes, listas, bloqueadas, en-cadena, fallidas, imaginación | `centro-mando.tsx` pulso cabecera |
| **Olas e informes** | Lista de olas, informe por ola, aprendizajes | `PanelOlas`, `PanelAprendizaje`, `InformeOla` |
| **Publicación** | Commits pendientes, Publicar, Actualizaciones por capas, Mejoras por neurona | pestañas `commits`, `publicar`, `actualizaciones`, `mejoras-neurona` |
| **Te toca a ti** | Acciones que esperan a Maggasukha (AX1) | panel `Te toca a ti` |

#### **AGENTES** — Flota, cómo piensan, qué saben
| Subsección | Contenido | Origen actual |
|------------|-----------|---------------|
| **Flota** | Modelos, créditos, proveedores, tokens, Jev, contenedores, antigravity | pestañas `flota`, `novedades-modelos`, `higgsfield`, `neurona`, `servidor` |
| **Directores** | Astra, Taller, Áreas, Contextos, Memorias, Entornos, Reportes, Chat | pestañas `astra`, `taller`, `areas`, `contextos`, `memorias`, `entornos`, `reportes`, `chat` |
| **Voces & Aprendizaje** | PanelVoces, PanelAprendizaje, Producción audiovisual | pestañas `voces`, `aprendizaje`, `produccion-audiovisual` |

#### **HERRAMIENTAS** — Plugins, Skills, Conexiones, Mapas (NUEVO)
| Subsección | Contenido | Nota |
|------------|-----------|------|
| **Plugins** | Catálogo instalable, MCP por rol, estado de cada plugin | desde `config/mcp-por-rol-1213.json`, `PanelConfiguracionMetaGenesis > headless` |
| **Habilidades (Skills)** | Skills del OS, catálogo bajable, `starseed-puente skills` | `scripts/puente/catalogo_skills_1213.py`, Biblioteca |
| **Conexiones** | Mesh/LoRa, Wi-Fi, BLE, daemon, Syncthing, Supabase Realtime, malla de neuronas | `ConnectionsCenter`, `/red-mesh`, `panel-capas-red`, `panel-recursos-red` |
| **Mapas** | Grafo de dependencias, topología de red, mapa 3D de flujos/canales | `PanelGrafo`, `PanelCapasRed`, `EditorFlujos` (vista 3D), `ArbolCanal` (vista 3D) |

#### **PROYECTOS** — Espacio de trabajo tipo IDE unificado (NUEVO)
| Subsección | Contenido | Origen actual |
|------------|-----------|---------------|
| **Canales** | Vista unificada: Archivos + Árbol + Sincronía + Editor + Generar en paneles laterales plegables | `espacio/` (5 pestañas → 1 vista) |
| **Flujos** | Editor de flujos + Historial + Paleta, con panel lateral de contexto | `flujos/` (ya bastante cohesionado) |
| **Chats** | Chats tipo Astraura por canal (Dirección, General, Audiovisual, Avisos) + pantalla completa | `PanelCanales`, `ChatDirector`, `PanelChatEspecializado` |
| **Contextos** | Contextos compartidos entre agentes, import/export, plantillas | `PanelContextos`, `canales-especializados.ts` |
| **Mapas de proyecto** | Vista grafo de archivos, dependencias, tareas vinculadas | `PanelGrafo`, `ArbolCanal`, `EditorFlujos` |

#### **AJUSTES** — Configuración global
| Subsección | Contenido | Origen actual |
|------------|-----------|---------------|
| **General** | PanelAjustes (enjambre, flota, vigilante), Selección compartida | `PanelAjustes`, `AjustesDirector`, `SelectorColorSeleccion` |
| **Director Presidente** | Enrutamiento, timeouts, salud, respaldo flota gratis | `PanelConfiguracionMetaGenesis > presidente` |
| **Canales unificados** | Espejo Hermes/Telegram/Astraura/Nube | `PanelConfiguracionMetaGenesis > canales` |
| **Headless** | Acciones CLI, registros saneados, fuentes de registro | `PanelConfiguracionMetaGenesis > headless` |
| **Accesos y Túnel** | Quién entra, estado del túnel MetaGenesis | `MetaGenesisAccesos`, `TunelMetaGenesisEstado` |
| **Identidad y tema** | Presets curados, tokens, modo cristal/oscuro | `curated-presets.ts`, `theme-catalog.ts` |

---

## 3. Qué se agrupa y qué se esconde tras menú

| Antes (pestaña visible) | Después | Dónde vive |
|-------------------------|---------|------------|
| Procesos, Director, Olas e informes | **TRABAJO ▸ Pulso / Olas / Publicación / Te toca** | Menú familia TRABAJO |
| Flota, Novedades modelos, Higgsfield, Neurona, Servidor, Producción AV, Voces, Aprendizaje | **AGENTES ▸ Flota / Directores / Voces y Aprendizaje** | Menú familia AGENTES |
| Astra, Taller, Áreas, Contextos, Memorias, Entornos, Reportes, Chat | **AGENTES ▸ Directores** (submenú) | Submenú en AGENTES |
| Canales StarSeed, MetaGeminis, Oficina 3D | **PROYECTOS ▸ Chats / Oficina 3D** | PROYECTOS |
| Capas, Recursos de la red, Espacios y nodos | **HERRAMIENTAS ▸ Conexiones / Mapas** | HERRAMIENTAS |
| Directores, General, Accesos, Túnel MetaGenesis | **AJUSTES ▸ General / Director Presidente / Canales / Headless / Accesos** | AJUSTES |
| Configuración MetaGenesis (7 tabs) | **AJUSTES ▸ 6 secciones agrupadas** | AJUSTES |

**Regla:** Nada se elimina; todo se reubica. Lo que estaba en primer nivel y era de uso ocasional pasa a submenú. Lo que se usa a diario (Pulso, Flota, Canales, Flujos) queda a un clic en la familia correspondiente.

---

## 4. Navegación y diseño para pantallas chicas

### 4.1 Breakpoints y comportamiento
| Ancho | Comportamiento |
|-------|----------------|
| **≥ 1024 px (escritorio)** | Barra superior con 5 familias como botones + búsqueda; submenú al hover/clic; pestañas internas en `TabsList` horizontal |
| **768–1023 px (tablet)** | Igual pero familias en `TabsList` scrollable; submenú en `Popover`/`Sheet` lateral |
| **430–767 px (móvil grande)** | Botón hamburguesa abre `Sheet` con lista de familias; al elegir familia, segunda `Sheet` con subsecciones; búsqueda persistente en cabecera |
| **≤ 429 px (móvil/plegable)** | Una sola `Sheet` a pantalla completa: familias → subsecciones → contenido; textos completos (sin truncar), dianas ≥ 44 px, `min-h-[44px]` en todo botón/enlace |

### 4.2 Reglas de accesibilidad y estética
- **Textos:** Escala 1.25 (base 16 px, +1 = 20 px, +2 = 25 px, +3 = 31.25 px) — `memory/diseno/armonia.md` §28–42
- **Espaciado:** Fibonacci (8, 13, 21, 34, 55 px) — `memory/diseno/armonia.md` §44–62
- **Radios:** Familia OS (14, 20, 24, 30, 40 px) — `memory/diseno/armonia.md` §72–78
- **Contraste:** ≥ 4.5:1 siempre; tokens Trinity (Zenith/Horizon/Logic/Anchor) — `memory/diseno/identidades.md` §24–30
- **Geometría:** Vesica Piscis para solapamiento trabajo/agentes; Flor de la Vida en fondos de Mapas; Espiral áurea guiando el ojo en Project view — `memory/diseno/armonia.md` §92–132
- **Motion:** 150–300 ms, solo `transform`/`opacity`; respeta `prefers-reduced-motion` — `mando-cristal.css` §8–19
- **Cursor:** `cursor-pointer` en todo lo clicable

---

## 5. Componentes clave a crear/modificar

### 5.1 Nueva navegación principal
- `NavegacionPrincipalMetaGenesis` — barra superior fija con 5 familias, búsqueda global, menú hamburguesa responsive
- `SubmenuFamilia` — Popover/Sheet con subsecciones, iconos, atajos de teclado
- `IndicadorContexto` — muestra familia + subsección activa (migajas)

### 5.2 Vista unificada de Canales (IDE)
- `CanalWorkspace` — layout de 3 paneles: **Izq** (Árbol/Archivos plegable), **Centro** (Editor/Sincronía/Generar con tabs internos), **Der** (Contexto/Chat/Mapa plegable)
- `PanelLateralPlegable` — reutiliza `SeccionPlegable` con persistencia por canal
- `TabsInternosCanal` — Archivos · Árbol · Sincronía · Editor · Generar (scrollable en móvil)

### 5.3 Vista de Proyectos (dashboard)
- `ProyectosDashboard` — tarjetas φ (1.618:1) por proyecto: nombre, canal, último commit, estado flujo, acceso rápido a Chats/Flujos/Mapa
- `ProyectoDetalle` — vista detallada con pestañas internas: Canales · Flujos · Chats · Contextos · Mapa

### 5.4 Herramientas: Plugins / Skills / Conexiones / Mapas
- `PluginsPanel` — tabla con estado (activo/inactivo/requiere aprobación), MCP por rol, versión fija
- `SkillsPanel` — catálogo bajable, instaladas, `starseed-puente skills` integrado
- `ConexionesPanel` — pestañas: Mesh · Wi-Fi · BLE · Daemon · Syncthing · Realtime · Malla neuronas
- `MapasPanel` — selector: Grafo dependencias · Topología red · Mapa 3D flujos · Mapa 3D canales

### 5.5 Chats tipo Astraura (por canal)
- `ChatCanalAstraura` — reutiliza componente de pestaña "Chats" de `/agent` (asistente-ui), especializado por `canalPorPuenteAstraura`: cabecera plegable con herramientas propias del canal, zona mensajes grande, pantalla completa, buscar, adjuntos, citar, fijar, filtros por autor

---

## 6. Orden de implementación (fases)

| Fase | Qué | Archivos nuevos | Archivos modificados | Pruebas |
|------|-----|-----------------|----------------------|---------|
| **1** | Navegación principal + familias | `NavegacionPrincipalMetaGenesis.tsx`, `SubmenuFamilia.tsx`, `IndicadorContexto.tsx` | `centro-mando.tsx` (usa nueva nav), `navegacion-pestanas-metagenesis.tsx` (depreca) | `navegacion-principal.test.tsx`, `submenu-familia.test.tsx` |
| **2** | Vista unificada Canales (IDE) | `CanalWorkspace.tsx`, `PanelLateralPlegable.tsx`, `TabsInternosCanal.tsx` | `espacio/` (5 archivos → importan nuevos), `centro-mando.tsx` (pestaña `canales` usa `CanalWorkspace`) | `canal-workspace.test.tsx`, `panel-lateral-plegable.test.tsx` |
| **3** | Familia HERRAMIENTAS (Plugins, Skills, Conexiones, Mapas) | `PluginsPanel.tsx`, `SkillsPanel.tsx`, `ConexionesPanel.tsx`, `MapasPanel.tsx` | `centro-mando.tsx` (nueva familia), `panel-configuracion-metagenesis.tsx` (mueve headless/conexiones) | Cada panel su `.test.tsx` |
| **4** | Familia PROYECTOS (Dashboard + Detalle + Chats Astraura) | `ProyectosDashboard.tsx`, `ProyectoDetalle.tsx`, `ChatCanalAstraura.tsx` | `centro-mando.tsx` (nueva familia), `panel-canales.tsx` (usa `ChatCanalAstraura`) | `proyectos-dashboard.test.tsx`, `chat-canal-astraura.test.tsx` |
| **5** | Reorganización AJUSTES (6 secciones) | — | `PanelConfiguracionMetaGenesis.tsx` (reagrupa secciones), `centro-mando.tsx` | `panel-configuracion.test.tsx` |
| **6** | Pulido responsive, tokens, geometría, tests de integración | — | Todos los anteriores + `mando-cristal.css` (tokens nuevos), `globals.css` (tokens fluidos) | `responsive.test.tsx`, `tokens-armonia.test.ts` |

---

## 7. Criterios de aceptación globales

1. **Navegación:** 5 familias en primer nivel; 0 pestañas sueltas en barra principal; búsqueda global funciona en < 200 ms
2. **Canales:** Una sola pestaña "Canales" abre `CanalWorkspace` con 3 paneles plegables; cambiar de archivo no recarga la vista
3. **Herramientas:** 4 subsecciones accesibles desde familia HERRAMIENTAS; cada panel carga diferido (`next/dynamic`)
4. **Proyectos:** Dashboard muestra tarjetas φ; al entrar se ve Chats/Flujos/Contextos/Mapa sin cambiar de familia
5. **Chats:** `ChatCanalAstraura` tiene zona mensajes ≥ 60 % alto, pantalla completa con transición 200 ms, buscar en hilo, filtros por autor
6. **Responsive:** 0 textos cortados en 280/360/430/768/1024/1280/1920/3840 px; dianas ≥ 44 px; contraste ≥ 4.5:1; sin overflow horizontal
7. **Tokens:** Solo tokens existentes (`globals.css`, `mando-cristal.css`, `theme_params.json`); 0 hex nuevos
8. **Tests:** Cada archivo nuevo tiene su `.test.tsx` con vitest; `bash scripts/enjambre/tsc-turno.sh` y `npx vitest run <archivo>` en verde
9. **Performance:** Pestañas pesadas (Oficina 3D, Voces, Canales, Astra, Memorias, Flujos) siguen cargando diferido; nueva nav < 50 KB gzipped

---

## 8. Referencias de diseño aplicadas

- **Identidad Genesis:** cristal blur 10 px, neon cian/violeta/ámbar, radio 0.85rem — `memory/diseno/identidades.md` §24–30
- **Armonía:** φ tipográfico, Fibonacci espacio, rejilla áurea 38.2/61.8, radios armónicos, vesica/flor/metatrón/espiral — `memory/diseno/armonia.md`
- **Reglas UI:** tokens, contraste, dianas, overflow, estados, checklist multitema — `design-system/starseed-system/DESIGN_RULES.md`
- **Presets curados:** 12 identidades para briefs por estado de ánimo — `src/lib/themes/curated-presets.ts`
- **Navegación OS:** OmniDock, App Launcher, Trinity Control Center, Hub Conexiones — `metagenesis.md` §11