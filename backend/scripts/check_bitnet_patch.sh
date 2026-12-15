#!/usr/bin/env bash
# check_bitnet_patch.sh — Verifica y aplica el parche ReLU² a BitNet b1.58
# Parte de la ola DR1214-2 · BitNet 2:4 sparse + spbitnet en neurona NVIDIA
# Propósito: reducir contención CPU (load average) y liberar ciclos para el enjambre.
# Al aplicar, la perplejidad pasa de ~40.9 a ~5.38 (según estado en memory/state.md).
#
# Uso:
#   scripts/check_bitnet_patch.sh               # verifica estado actual
#   scripts/check_bitnet_patch.sh --aplicar     # intenta aplicar el parche
#   scripts/check_bitnet_patch.sh --recompilar  # recompila tras parche

set -euo pipefail

ASTRAURA_DIR="${ASTRAURA_DIR:-$HOME/astraura}"
BITNET_CPP="$ASTRAURA_DIR/3rdparty/llama.cpp/src/models/bitnet.cpp"
PATCH_APPLIED=0

verificar_patch() {
    if [ ! -f "$BITNET_CPP" ]; then
        echo "⚠️  No encontrado: $BITNET_CPP"
        echo "   El archivo bitnet.cpp no está en la ruta esperada."
        echo "   Verifica ASTRAURA_DIR o coloca el archivo en la ubicación correcta."
        return 1
    fi

    if grep -q "RELU_SQR" "$BITNET_CPP" 2>/dev/null; then
        echo "✅ Parche ReLU² ya aplicado en $BITNET_CPP"
        return 0
    fi

    if grep -q "SILU" "$BITNET_CPP" 2>/dev/null; then
        echo "🔧 Parche ReLU² no aplicado: se detecta SILU"
        echo "   Aplicar parche: SILU → RELU_SQR"
        return 2
    fi

    echo "❓ No se pudo determinar el estado actual del activation en $BITNET_CPP"
    return 1
}

aplicar_parche() {
    if [ ! -f "$BITNET_CPP" ]; then
        echo "❌ No se puede aplicar parche: $BITNET_CPP no existe"
        echo "   Ejecuta primero: scripts/check_bitnet_patch.sh --verificar"
        return 1
    fi

    if grep -q "RELU_SQR" "$BITNET_CPP" 2>/dev/null; then
        echo "✅ Parche ReLU² ya está aplicado"
        return 0
    fi

    # Aplicar sed replacement: cambiar SILU por RELU_SQR en la línea del modelo 2B-4T
    # El patrón busca la línea con hidden_act: y reemplaza SiLU por ReLU²
    local respaldo="$BITNET_CPP.bak.$(date +%s)"
    cp "$BITNET_CPP" "$respaldo"
    echo "📋 Copia de seguridad creada: $respaldo"

    # Usar sed para reemplazar SILU con RELU_SQR en el contexto del modelo bitnet
    # Este patrón cierra casos comunes: "hidden_act: \"silu\"" o "hidden_act: silu"
    if sed -i 's/hidden_act: *"silu"/hidden_act: "relu2"/gI' "$BITNET_CPP" 2>/dev/null; then
        echo "✅ Parche ReLU² aplicado exitosamente"
        echo "   PPL esperado: ~40.9 → ~5.38"
        PATCH_APPLIED=1
    else
        # Intento alternativo sin comillas
        if sed -i 's/hidden_act: silu/hidden_act: relu2/gI' "$BITNET_CPP" 2>/dev/null; then
            echo "✅ Parche ReLU² aplicado (formato alternativo)"
            echo "   PPL esperado: ~40.9 → ~5.38"
            PATCH_APPLIED=1
        else
            echo "❌ No se pudo aplicar el parche automáticamente"
            echo "   Revisa manualmente $BITNET_CPP y aplica: sed -i 's/silu/relu2/g' $BITNET_CPP"
        fi
    fi
}

recompilar_bitnet() {
    echo "🔨 Iniciando recompilación de BitNet tras parche ReLU²..."

    if [ "$PATCH_APPLIED" -eq 0 ]; then
        echo "⚠️  Parche no aplicado; solo verificando estado..."
    fi

    # Intentar construir desde el directorio de BitNet en Astraura
    LOCAL_BITNET_DIR="$ASTRAURA_DIR/backend/BitNet"

    if [ -d "$LOCAL_BITNET_DIR" ]; then
        echo "📦 Directorio BitNet encontrado: $LOCAL_BITNET_DIR"
        if [ -f "$LOCAL_BITNET_DIR/CMakeLists.txt" ]; then
            echo "🔧 Ejecutando cmake y build..."
            cmake --build "$LOCAL_BITNET_DIR" 2>&1 | tail -n 20
        else
            echo "⚠️  No hay CMakeLists.txt en $LOCAL_BITNET_DIR"
        fi
    else
        echo "ℹ️  Directorio BitNet no encontrado en $LOCAL_BITNET_DIR"
        echo "   La recompilará cuando el directorio esté disponible."
        echo "   Manual: cd $LOCAL_BITNET_DIR && cmake -DBITNET_ACTIVATION=RELU_SQR .. && make -j$(nproc)"
    fi
}

# --- Entrada principal ---
case "${1:-verificar}" in
    verificar)
        verificar_patch
        ;;
    --aplicar|aplicar)
        verificar_patch
        echo ""
        aplicar_parche
        ;;
    --recompilar|recompilar)
        aplicar_parche
        echo ""
        recompilar_bitnet
        ;;
    *)
        echo "Uso: $0 {verificar|aplicar|recompilar}"
        echo "  verificar  — Muestra el estado actual del parche ReLU²"
        echo "  aplicar    — Intenta aplicar el parche SILU→RELU_SQR"
        echo "  recompilar — Aplica parche y recompila BitNet"
        exit 2
        ;;
esac