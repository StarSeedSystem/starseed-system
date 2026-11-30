#!/usr/bin/env bash
# Higgsfield Guardia v2 — wrapper que exige aprobación para generar.
# Fuente: ~/.starseed/herramientas/a1-guiones/higgsfield-guardia.sh
# Uso: higgsfield-guardia.sh <comando...>
# Variables de entorno:
#   HIGGSFIELD_APROBACION  — id de la propuesta aprobada (requerido para generar)
#   HIGGSFIELD_REAL        — binario real de higgsfield (por defecto: higgsfield)
#   STARSEED_REPO          — raíz del repo (para encontrar aprobaciones.json)

set -euo pipefail

HIGGSFIELD_REAL="${HIGGSFIELD_REAL:-higgsfield}"
STARSEED_REPO="${STARSEED_REPO:-${PWD}}"
APROBACIONES_JSON="${STARSEED_REPO}/starseed_memory_root/produccion/higgsfield/aprobaciones.json"

# Comandos que NO gastan créditos (pasan sin aprobación)
NO_GASTA=(
    "account" "workspace" "models" "presets" "voices" "auth"
    "generate cost" "generate list" "generate get" "generate wait"
    "projects" "folders" "assets" "upload" "soul-id" "workflow"
)

# Verifica si el comando está en la lista de no-gasta
es_no_gasta() {
    local cmd="$1"
    for ng in "${NO_GASTA[@]}"; do
        if [[ "$cmd" == "$ng"* ]]; then
            return 0
        fi
    done
    return 1
}

# Calcula sha256 del argv normalizado (JSON array compacto)
hash_comando() {
    local -a argv=("$@")
    python3 -c 'import json, hashlib, sys; print(hashlib.sha256(json.dumps(sys.argv[1:], separators=(",", ":")).encode()).hexdigest())' "${argv[@]}"
}

# Verifica la aprobación
verificar_aprobacion() {
    local id="$1"
    local cmd_hash="$2"

    if [[ ! -f "$APROBACIONES_JSON" ]]; then
        return 3
    fi

    local estado sha256 proyecto
    estado=$(jq -r --arg id "$id" '.[$id].estado // "none"' "$APROBACIONES_JSON")
    sha256=$(jq -r --arg id "$id" '.[$id].sha256 // ""' "$APROBACIONES_JSON")
    proyecto=$(jq -r --arg id "$id" '.[$id].proyecto // ""' "$APROBACIONES_JSON")

    if [[ "$estado" != "aprobada" ]]; then
        return 3
    fi
    if [[ -z "$sha256" || "$sha256" != "$cmd_hash" ]]; then
        return 3
    fi
    return 0
}

main() {
    local -a argv=("$@")
    local cmd_str="${argv[*]}"

    # Los comandos que no gastan SIEMPRE pasan (incluso con HIGGSFIELD_APROBACION inválido)
    if es_no_gasta "$cmd_str"; then
        exec "$HIGGSFIELD_REAL" "${argv[@]}"
    fi

    # Comandos que gastan: requieren HIGGSFIELD_APROBACION válida
    if [[ -z "${HIGGSFIELD_APROBACION:-}" ]]; then
        echo "ERROR: Se requiere HIGGSFIELD_APROBACION para '$cmd_str'" >&2
        exit 3
    fi

    local id="${HIGGSFIELD_APROBACION}"
    local cmd_hash
    cmd_hash=$(hash_comando "${argv[@]}")

    if ! verificar_aprobacion "$id" "$cmd_hash"; then
        echo "ERROR: Aprobación inválida o comando modificado (id=$id)" >&2
        exit 3
    fi

    # Aprobación válida: ejecutar
    exec "$HIGGSFIELD_REAL" "${argv[@]}"
}

main "$@"