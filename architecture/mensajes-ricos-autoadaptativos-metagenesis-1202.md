# Contrato · Mensajes ricos autoadaptativos y sincronía multi-nodo en MetaGenesis (`MCR1202`)

> **Fecha:** 2026-12-02 · **Dirección:** Antigravity (relevo principal)  
> **Canal principal:** `MetaGenesis · Dirección · Audiovisual y diseño` (`audiovisual.jsonl` + Hermes + `@StarSeed_Design_bot` en A1 + Antigravity + Maggabox + Google Drive)

## 1. Principio rector

MetaGenesis es el centro operativo único de diseño y producción audiovisual desde cualquier navegador, dispositivo o sesión de cuenta de Maggasukha:

1. **Enlaces externos (`https://...`) interactivos con tarjeta enriquecida:**  
   Se abren en una pestaña o ventana nueva (`target="_blank" rel="noopener noreferrer"`) y muestran vista previa completa con favicon, dominio, título, descripción y portada (`og:image`) obtenida de forma segura por `/api/mando/canal-preview?url=...` (con bloqueo SSRF para hosts privados/loopback y caché efímero).
2. **Enlaces internos y archivos de formato libre con visor autoadaptativo inteligente:**  
   Todo archivo producido por talleres y agentes llega como descriptor estructurado `archivos[]` en el mensaje y se adapta al tipo de contenido directamente en la conversación:
   - **Imágenes y vectores (`imagen`, `vector-svg`):** miniaturas y lienzo inline abiertos o ampliables en visor, mostrando variantes/resoluciones (`16:9`, `9:16`, `4:5`, `.svg` editable).
   - **Vídeo y audio (`video`, `audio`):** reproductores nativos `<video controls>` y `<audio controls>` inline para animáticas, cápsulas, camas Mi lidio y guías de voz.
   - **Animaciones HTML, líneas de tiempo y 3D (`hyperframes-html`, `timeline`, `blender-3d`, `lut`):** fichas ordenadas con inspección de estructura/extracto, conmutador de versiones y lanzamiento directo hacia su programa abierto de la Biblioteca (Blender, Inkscape, Penpot, Krita, Kdenlive, Olive, Natron, OpenTimelineIO, HyperFrames, FFmpeg, Audacity, Lienzo Universal, Pizarras).
   - **Documentos y datos (`markdown`, `json`, `csv`):** vista previa plegable con extracto legible, acceso directo al visor interno (`/biblioteca/visor`) y enlace principal a Biblioteca (Maggabox), manteniendo Google Drive como respaldo secundario discreto.
3. **Interactividad por archivo en el hilo:**  
   Cada archivo individual ofrece acciones contextuales sin salir del canal:
   - **Responder con cambios:** pre-carga en el compositor el contexto exacto del mensaje, archivo y versión (`respuesta_a`) para enviar correcciones trazables al director audiovisual / enjambre.
   - **Elegir versión / sugerencia:** conmuta entre variantes o versiones registradas en `versiones[]`.
   - **Abrir en programa / Biblioteca:** abre la ruta exacta de `produccion-starseed` en Biblioteca (Maggabox) o la herramienta abierta vinculada.
4. **Categoría, sincronización de cerebros/nodos y permisos de capa por entrega:**  
   Cada entrega adjunta:
   - `contexto`: `proyecto`, `paso`, `parte`, `plan`, `estado`.
   - `nodos_sync`: estado vivo por nodo/cerebro (`Mac taller`, `Maggabox capa privada`, `Oracle A1`, `Google Drive respaldo`, `Neuronas / Memoria StarSeed`).
   - `capa_permisos`: identificador de capa (`produccion-starseed`), visibilidad (`privada`), propietario (`@maggasukha`) y política de acceso (`lectura_escritura`).

## 2. Reglas de seguridad y privacidad

- Ningún endpoint de previsualización sirve credenciales, rutas del sistema fuera de `produccion-starseed` / `revision-taller` ni direcciones IP privadas (anti-SSRF).
- Todos los nombres civiles (incluido correo civil) quedan censurados (`tachar()` + `sin_nombres_entrega()`) antes de persistir o mostrar en pantalla.
- En producción pública (`starseed-os.vercel.app`), `/api/mando/*` continúa protegido tras `guardianMando`.

## 3. Ola modular UI/API en el enjambre (`cola-canal-rico-1202.json`)

| ID | Alcance puro/modular | Entregables en `src/` |
|---|---|---|
| `MCR1202A` | Parser de enlaces + tipos ricos + herramientas por formato | `src/lib/mando/mensajes-ricos-canal.ts` + test |
| `MCR1202B` | Utilidades puras de extracción OpenGraph/favicon + validación anti-SSRF/anti-traversal | `src/lib/mando/preview-enlaces-canal.ts` + test |
| `MCR1202C` | API local `/api/mando/canal-preview` (OG externo + media segura interna) | `src/app/api/mando/canal-preview/route.ts` |
| `MCR1202D` | Preservar `archivos`, `contexto`, `nodos_sync`, `capa_permisos` y `respuesta_a` en API canal | `src/lib/mando/canales-direccion-servidor.ts` + test |
| `MCR1202E` | Tarjeta interactiva de enlace externo (`target="_blank"`, favicon, portada) | `src/components/mando/tarjeta-enlace-externo.tsx` + test |
| `MCR1202F` | Visor inline autoadaptativo por formato + barra de nodos/cerebros y permisos | `src/components/mando/visor-archivo-mensaje.tsx` + `src/components/mando/metadatos-sincronia-mensaje.tsx` |
| `MCR1202G` | Integración en `PanelChatEspecializado` con «Responder con cambios» | `src/components/mando/panel-chat-especializado.tsx` + test |
