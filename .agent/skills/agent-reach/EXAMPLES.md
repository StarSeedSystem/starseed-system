# Ejemplos de uso de agent-reach

Estos ejemplos muestran cómo el enjambre debe invocar la skill `agent-reach` para diferentes escenarios.

## 1. Búsqueda pública básica (YouTube)
Si el usuario pregunta: *"¿Qué dicen en este video sobre StarSeed? [link-youtube]"*

**Agente:**
> "Usando la skill agent-reach (canal youtube)"
```bash
agent-reach read https://youtube.com/watch?v=ejemplo
```

## 2. Búsqueda en plataforma específica (GitHub)
Si el usuario pregunta: *"Busca repositorios de Rust sobre async en GitHub"*

**Agente:**
> "Usando la skill agent-reach (canal github)"
```bash
agent-reach github search "rust async" --limit 5
```

## 3. Gestión de canales
Si el usuario pregunta: *"¿Qué puedo hacer con la skill?"*

**Agente:**
```bash
agent-reach channels
```
