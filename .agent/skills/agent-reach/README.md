# Agent Reach Skill (`agent-reach`)

Acceso de solo lectura a contenido de plataformas y web externa (búsqueda, lectura de posts, comentarios, subtítulos de YouTube, repositorios de GitHub) para agentes y enjambre de StarSeed OS.

## Descripción

Esta skill proporciona capacidades de "sentidos web" (web-senses) gratuitas mediante el CLI de Agent-Reach (v1.6) y el proxy seguro de StarSeed OS (`/api/agent-reach/*`).

## Estructura de la Skill

```text
agent-reach/
├── SKILL.md           — Instrucciones principales y flujo de trabajo
├── README.md          — Este archivo de documentación y ejemplo de uso
└── references/        — Referencias de capacidades, sesiones y mantenimiento
    ├── capabilities.md
    ├── maintenance.md
    └── sessions.md
```

## Ejemplo de Uso en el Enjambre

```bash
# Buscar en la web de forma gratuita
agent-reach web-search "starseed os" --limit 5

# Leer una página web o artículo
agent-reach read-web "https://example.org/articulo"

# Obtener transcripción de YouTube
agent-reach youtube-transcript "https://youtu.be/ejemplo"

# Leer repositorio de GitHub
agent-reach github-read "Panniantong/Agent-Reach"
```

## Integración en StarSeed OS

- **Cliente seguro:** `src/lib/integrations/clients/agent-reach.ts`
- **Comandos y validación (módulo puro):** `src/lib/integrations/agent-reach-comandos.ts`
- **Proxy de servidor:** `src/app/api/agent-reach/[capability]/route.ts`
- **Pruebas unitarias:** `src/lib/integrations/__tests__/agent-reach-cliente.test.ts` y `src/lib/integrations/__tests__/agent-reach-comandos.test.ts`
