# Ejemplos de Uso de Agent-Reach en el Enjambre

## Ejemplo 1: Buscar en GitHub y Leer Repositorio

### Tarea del Enjambre
```json
{
  "id": "TG1-agent-reach-github",
  "ola": "investigacion-1025",
  "titulo": "Obtener README de StarSeed System desde GitHub",
  "archivos": [".agent/skills/agent-reach/README.md"],
  "depende": [],
  "prompt": "Usa la skill agent-reach para leer el README del repositorio StarSeedSystem/starseed-system en GitHub. Extrae la descripción principal, el stack tecnológico y las instrucciones de instalación. Entrega el resultado en Markdown listo para incluir en documentación."
}
```

### Invocación del Agente
```
using the agent-reach skill (channel github)
```

### Llamada al Proxy (interna)
```bash
POST /api/agent-reach/github-read
{ "repo": "StarSeedSystem/starseed-system" }
```

### Respuesta Esperada
```json
{
  "ok": true,
  "content": "### StarSeed System\n\nSistema Operativo Social Descentralizado...\n\nFuente: https://github.com/StarSeedSystem/starseed-system",
  "items": [
    {
      "title": "StarSeed System",
      "url": "https://github.com/StarSeedSystem/starseed-system",
      "author": "StarSeedSystem",
      "published_at": "2026-10-25T10:30:00Z",
      "text": "Sistema Operativo Social Descentralizado...\n\n## Stack\n- Next.js 15\n- React 19\n- TypeScript\n- Tailwind + shadcn/ui\n- Supabase\n\n## Instalación\n```bash\ngit clone https://github.com/StarSeedSystem/starseed-system\ncd starseed-system\nnpm install\nnpm run dev\n```"
    }
  ],
  "meta": { "capability": "github-read" }
}
```

### Resultado para la Tarea
El agente recibe el Markdown en `content` y lo incluye directamente en su entrega.

---

## Ejemplo 2: Buscar en la Web (Búsqueda Pública)

### Tarea del Enjambre
```json
{
  "id": "TG2-agent-reach-web",
  "ola": "investigacion-1025",
  "titulo": "Buscar referencias de arquitectura descentralizada",
  "archivos": [],
  "depende": [],
  "prompt": "Usa la skill agent-reach para buscar 'decentralized social operating system architecture' en la web. Limita a 5 resultados. Entrega un resumen con título, URL y extracto de cada resultado."
}
```

### Invocación del Agente
```
using the agent-reach skill (channel web)
```

### Llamada al Proxy
```bash
POST /api/agent-reach/web-search
{ "q": "decentralized social operating system architecture", "limit": 5 }
```

### Respuesta Esperada
```json
{
  "ok": true,
  "content": "### Decentralized Social Network Architecture\n\nExplora patrones de arquitectura para redes sociales descentralizadas...\n\nFuente: https://example.org/arch\n\n---\n\n### Solid Project: Technical Architecture\n\nArquitectura basada en pods de datos personales...\n\nFuente: https://solidproject.org/architecture",
  "items": [
    { "title": "Decentralized Social Network Architecture", "url": "https://example.org/arch", "text": "Explora patrones..." },
    { "title": "Solid Project: Technical Architecture", "url": "https://solidproject.org/architecture", "text": "Arquitectura basada..." }
  ],
  "meta": { "capability": "web-search" }
}
```

---

## Ejemplo 3: Obtener Transcripción de YouTube

### Tarea del Enjambre
```json
{
  "id": "TG3-agent-reach-youtube",
  "ola": "investigacion-1025",
  "titulo": "Transcribir video sobre arquitectura P2P",
  "archivos": [],
  "depende": [],
  "prompt": "Usa la skill agent-reach para obtener la transcripción del video de YouTube https://youtu.be/abc123 sobre arquitectura P2P. Entrega el texto completo en Markdown."
}
```

### Invocación del Agente
```
using the agent-reach skill (channel youtube)
```

### Llamada al Proxy
```bash
POST /api/agent-reach/youtube-transcript
{ "url": "https://youtu.be/abc123" }
```

---

## Ejemplo 4: Buscar en Bilibili (Contenido Chino)

### Tarea del Enjambre
```json
{
  "id": "TG4-agent-reach-bilibili",
  "ola": "investigacion-1025",
  "titulo": "Buscar tutoriales de Next.js en Bilibili",
  "archivos": [],
  "depende": [],
  "prompt": "Usa la skill agent-reach para buscar 'Next.js 15 tutorial' en Bilibili. Limita a 3 resultados. Entrega título, URL y descripción de cada video."
}
```

### Invocación del Agente
```
using the agent-reach skill (channel bilibili)
```

### Llamada al Proxy
```bash
POST /api/agent-reach/bilibili
{ "q": "Next.js 15 tutorial", "limit": 3 }
```

---

## Ejemplo 5: Health Check (Verificar Instalación)

### Tarea del Enjambre
```json
{
  "id": "TG5-agent-reach-health",
  "ola": "investigacion-1025",
  "titulo": "Verificar que agent-reach está instalado y funcional",
  "archivos": [],
  "depende": [],
  "prompt": "Usa la skill agent-reach para hacer health check. Verifica que el binario responde y devuelve versión. Si falla, documenta el error y sugiere instalación."
}
```

### Invocación del Agente
```
using the agent-reach skill (channel health)
```

### Llamada al Proxy
```bash
GET /api/agent-reach/health
```

### Respuesta Esperada (Éxito)
```json
{
  "ok": true,
  "service": "starseed-agent-reach-proxy",
  "version": "1.6.0"
}
```

### Respuesta Esperada (Fallo - No Instalado)
```json
{
  "ok": false,
  "error": "agent-reach no está instalado en esta neurona.",
  "hint": "Instala Agent-Reach con: uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip (queda en ~/.local/bin). Ojo: el paquete «agent-reach» de PyPI NO es este proyecto; no uses pip ni npx."
}
```

---

## Patrones de Uso Comunes en Tareas del Enjambre

### 1. Investigación Multi-Fuente
```text
Tarea: "Investiga cómo implementan autenticación descentralizada Farcaster, Lens y Bluesky"

Secuencia:
1. using the agent-reach skill (channel github) → leer repos oficiales
2. using the agent-reach skill (channel web) → buscar artículos técnicos
3. using the agent-reach skill (channel youtube) → transcribir charlas técnicas
4. Sintetizar hallazgos en Markdown
```

### 2. Verificación de Documentación
```text
Tarea: "Verifica que la docs de StarSeed OS en GitHub está actualizada"

Secuencia:
1. using the agent-reach skill (channel github) → leer README y docs/
2. Comparar con versión desplegada en starseed-os.vercel.app
3. Reportar discrepancias
```

### 3. Monitoreo de Competidores/Referencias
```text
Tarea: "Busca lanzamientos recientes de 'decentralized social network' en GitHub"

Secuencia:
1. using the agent-reach skill (channel web) → búsqueda con query específica
2. Filtrar por fecha y relevancia
3. Entregar tabla comparativa
```

---

## Manejo de Errores en el Enjambre

### Caso: NEED_SETUP (agent-reach no instalado)
```text
El agente reporta:
"agent-reach no está instalado en esta neurona. Para instalar:
uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip
El binario quedará en ~/.local/bin/agent-reach"
```
**Acción**: La tarea queda `bloqueada` hasta que la dirección instale en la neurona.

### Caso: RATE_LIMITED (Plataforma limita)
```text
El agente reporta:
"GitHub rate-limited; retry after 60s. Esperando..."
```
**Acción**: El agente espera y reintenta una vez; si persiste, usa fuente alternativa (web search).

### Caso: UPSTREAM_BROKEN (Canal roto)
```text
El agente reporta:
"Canal youtube temporalmente no disponible (UPSTREAM_BROKEN). Usando web search como alternativa."
```
**Acción**: El agente cambia a `web-search` con query `site:youtube.com "término"`.

---

## Checklist para Agentes que Usan Esta Skill

- [ ] Digo "using the agent-reach skill (channel X)" antes de invocar
- [ ] Uso IDs del cliente (`web-search`, `read-web`, `github-read`, `youtube-transcript`, `bilibili`, `health`)
- [ ] Valido que la entrada no tenga hosts privados/locales (SSRF)
- [ ] Manejo `ok: false` ramificando por `error.code` según la tabla
- [ ] Entrego resultados públicos aunque falle login (R1)
- [ ] No encadeno múltiples invocaciones en una tarea
- [ ] Si `NEED_SETUP`, reporto comando exacto de instalación y bloqueo tarea
- [ ] Verifico tests pasan: `npx vitest run src/lib/integrations/__tests__/agent-reach-comandos.test.ts`