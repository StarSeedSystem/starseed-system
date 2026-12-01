# Copias de Proyectos · Política y Medios

> **Regla dorada:** ningún proyecto depende solo de esta Mac. Cada proyecto debe tener
> copias automáticas y comprobadas en GitHub, Maggabox, Google Drive y el A1.

## Política General

- **Copias obligatorias:** cada proyecto debe existir en 4 medios: repositorio GitHub principal, Maggabox (espejo rsync), Google Drive ("StarSeed · copias de proyectos") y Oracle A1 (bundle ligero + archivos no versionados).
- **Exclusión de claves:** nunca se suben archivos `.env`, `.env.local`, `*.pem`, credenciales de Stripe o `backup_code.txt` en ningún medio. Se excluyen automáticamente con rsync `--filter` y verificación por huella SHA-256.
- **Rsync con huella:** `respaldo_proyectos.py` calcula SHA-256 de todos los archivos (excluyendo `.git`, `node_modules`, `.next`) y solo rsync si la huella cambió hace más de 24 h.
- **Google Drive:** carpeta `StarSeed · copias de proyectos`, subida vía `respaldo_maggabox.py` con `--omitir node_modules`. Cada proyecto en subcarpeta propia.
- **Oracle A1:** copia ligera con `git bundle` de la rama principal + rsync de archivos no versionados críticos (config, datos, sin node_modules).
- **Maggabox:** reflejo automático desde GitHub (`StarSeed-almacen/espejo/repos.txt`). El repositorio privado `audiomorphic-ar` necesita acceso de solo lectura.
- **Proyectos sin git:** crearles repositorio PRIVADO y subirlos sin claves. El primer commit es un README con la descripción del proyecto.

## Inventario Actual (30-11-2026)

| Proyecto | Git | GitHub | Maggabox | Google Drive | A1 |
|---|---|---|---|---|---|
| `starseed-os-main` | ✅ | `StarSeedSystem/starseed-system` | ✅ (espejo) | ❌ | ❌ |
| `IA 1.58 bit` | ✅ | `StarSeedSystem/astraura` | ❌ (40 archivos sin confirmar) | ❌ | ❌ |
| `Invitación de Evento Manifiesto StarSeed` | ❌ | ❌ | ❌ | ❌ | ❌ |
| `omnifrecuencias-holográficas` | ✅ | `alexbordongarrigos/omnifrecuencias` | ✅ (3ef6b6c) | ❌ | ❌ |
| `Audiomorphic FULL` | ❌ (solo Mac) | ❌ | ❌ | ❌ | ❌ |
| `starseed-opus` | ❌ (solo Mac, 886 MB) | ❌ | ❌ | ❌ | ❌ |
| `MaggaAnanda` | ✅ | (privado) | ❌ | ❌ | ❌ |
| `StarSeed-Nexus` | ✅ | (Nexus/Café) | ❌ | ❌ | ❌ |
| `Starseed-Cafe-Fresh` | ✅ | (Café) | ❌ | ❌ | ❌ |
| `hand-tracking-cursor` | ✅ | (al día con GitHub) | ❌ | ❌ | ❌ |

## Estados Pendientes

- **IA 1.58 bit:** subir 40 archivos de datos confirmados a GitHub y crear copias en Drive y A1.
- **Invitación de Evento Manifiesto:** crear repositorio y subir sin claves.
- **Audiomorphic FULL:** subir a GitHub (privado) con acceso de solo lectura en Maggabox; excluir `.env.local` y `stripe_backup_code.txt`.
- **starseed-opus:** subirse a GitHub (privado) y crear copias Mirror.
- **Todos los proyectos:** completar copias en Google Drive y A1 con agenda DIR1201A.

## Flujo de Sincronización

1. `respaldo_proyectos.py descubrir` → lista proyectos con git o marcados
2. Para cada proyecto:
   - **Maggabox:** `rsync --filter` excluyendo `.env`, `*.pem`, `backup_code.txt`, `node_modules`, `.next`
   - **Google Drive:** upload a `StarSeed · copias de proyectos/<nombre>/` (sin node_modules)
   - **A1:** `git bundle create` + rsync de archivos críticos
3. Calcular huella SHA-256; solo copiar si cambió hace >24 h
4. Registrar en `starseed_memory_root/state.md` fecha y medio

## Comandos de Verificación

```bash
python3 scripts/puente/respaldo_proyectos.py --list    # lista proyectos
python3 scripts/puente/respaldo_proyectos.py --check   # verifica huellas y estado
```
