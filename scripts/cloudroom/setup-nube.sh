#!/bin/sh
# StarSeed · MetaGenesis: opencode con los proveedores GRATUITOS; las claves llegan como variables de entorno de Cloudroom (nunca en este script).
# Modelos gratuitos por defecto, reutilizando hilos de Cloudroom existentes.
mkdir -p "$HOME/.config/opencode"
cat > "$HOME/.config/opencode/opencode.json" <<'JSON'
{
 "$schema": "https://opencode.ai/config.json",
 "lsp": {
  "typescript": {
   "disabled": true
  }
 },
 "provider": {
  "nvidia": {
   "npm": "@ai-sdk/openai-compatible",
   "name": "NVIDIA NIM (StarSeed)",
   "options": {
    "baseURL": "https://integrate.api.nvidia.com/v1",
    "apiKey": "{env:NVIDIA_API_KEY}"
   },
   "models": {
    "nvidia/minimaxai/minimax-m3.1-flash": {
     "name": "MiniMax M3.1 Flash (NIM)"
    },
    "nvidia/z-ai/glm-5.3-flash": {
     "name": "GLM 5.3 Flash (NIM)"
    },
    "nvidia/moonshotai/kimi-k3.1-pro": {
     "name": "Kimi K3.1 Pro (NIM)"
    },
    "z-ai/glm-5.3-free": {
     "name": "GLM 5.3 (Free)"
    }
   }
  },
  "xkiro": {
   "npm": "@ai-sdk/openai-compatible",
   "name": "xKiro (StarSeed)",
   "options": {
    "baseURL": "https://api.xkiro.com/v1",
    "apiKey": "{env:XKIRO_API_KEY}"
   },
   "models": {
    "xkiro/qwen/qwen3-coder-plus:free": {
     "name": "Qwen3 Coder Plus (Free)"
    },
    "xkiro/qwen/qwen3.8-max:free": {
     "name": "Qwen3.8 Max (Free)"
    },
    "xkiro/minimax/minimax-m3:free": {
     "name": "MiniMax M3 (Free)"
    },
    "xkiro/qwen/qwen3.7-plus:free": {
     "name": "Qwen3.7 Plus (Free)"
    }
   }
  },
  "groq": {
   "npm": "@ai-sdk/openai-compatible",
   "name": "Groq (StarSeed)",
   "options": {
    "baseURL": "https://api.groq.com/openai/v1",
    "apiKey": "{env:GROQ_API_KEY}"
   },
   "models": {
    "groq/gpt-oss-120b": {
     "name": "GPT OSS 120B"
    },
    "groq/gpt-oss-20b": {
     "name": "GPT OSS 20B"
    },
    "groq/llama-3.1-8b-instant": {
     "name": "Llama 3.1 8B Instant"
    }
   }
  },
  "aihubmix": {
   "npm": "@ai-sdk/openai-compatible",
   "name": "AIHubMix",
   "options": {
    "baseURL": "https://aihubmix.com/v1",
    "apiKey": "{env:AIHUBMIX_API_KEY}"
   },
   "models": {
    "aihubmix/gemini-3.7-flash-free": {
     "name": "Gemini 3.7 Flash (Free)"
    },
    "aihubmix/coding-glm-5.3-free": {
     "name": "GLM 5.3 Coding (Free)"
    },
    "aihubmix/coding-minimax-m3-free": {
     "name": "MiniMax M3 Coding (Free)"
    },
    "aihubmix/coding-kimi-k3-free": {
     "name": "Kimi K3 Coding (Free)"
    }
   }
  },
  "deepapi": {
   "npm": "@ai-sdk/openai-compatible",
   "name": "DeepAPI",
   "options": {
    "baseURL": "https://api.deepapi.dev/v1",
    "apiKey": "{env:DEEPAPI_API_KEY}"
   },
   "models": {
    "deepapi/deepseek-v4.1-flash-free": {
     "name": "DeepSeek V4.1 Flash (Free)"
    }
   }
  },
  "tokenrouter": {
   "npm": "@ai-sdk/openai-compatible",
   "name": "TokenRouter",
   "options": {
    "baseURL": "https://api.tokenrouter.com/v1",
    "apiKey": "{env:TOKENROUTER_API_KEY}"
   },
   "models": {
    "tokenrouter/z-ai/glm-5.3-free": {
     "name": "GLM 5.3 (Free)"
    }
   }
  },
  "gemini": {
   "npm": "@ai-sdk/openai-compatible",
   "name": "Gemini (StarSeed)",
   "options": {
    "baseURL": "https://generativelanguage.googleapis.com/v1beta/openai",
    "apiKey": "{env:GEMINI_API_KEY}"
   },
   "models": {
    "gemini/gemini-3.6-flash": {
     "name": "Gemini 3.6 Flash"
    },
    "gemini/gemini-2.5-flash": {
     "name": "Gemini 2.5 Flash"
    }
   }
  }
 }
}
JSON
mkdir -p "$HOME/.pi/agent"
# models.json para Pi: incluye gemini porque room-cli cloud env list sí muestra GEMINI_API_KEY
cat > "$HOME/.pi/agent/models.json" <<'JSON'
{
 "$schema": "https://pi.dev/schemas/models.schema.json",
 "providers": {
  "nvidia": {
   "baseUrl": "https://integrate.api.nvidia.com/v1",
   "api": "openai-completions",
   "apiKey": "$NVIDIA_API_KEY",
   "models": [
    {
     "id": "nvidia/z-ai/glm-5.3-flash"
    },
    {
     "id": "nvidia/minimaxai/minimax-m3.1-flash"
    },
    {
     "id": "z-ai/glm-5.3-free"
    }
   ]
  },
  "xkiro": {
   "baseUrl": "https://api.xkiro.com/v1",
   "api": "openai-completions",
   "apiKey": "$XKIRO_API_KEY",
   "headers": {
    "User-Agent": "StarSeed-MetaGenesis/1.0"
   },
   "models": [
    {
     "id": "xkiro/qwen/qwen3-coder-plus:free"
    },
    {
     "id": "xkiro/qwen/qwen3.8-max:free"
    },
    {
     "id": "xkiro/minimax/minimax-m3:free"
    }
   ]
  },
  "gemini": {
   "baseUrl": "https://generativelanguage.googleapis.com/v1beta/openai",
   "api": "openai-completions",
   "apiKey": "$GEMINI_API_KEY",
   "models": [
    {
     "id": "gemini/gemini-3.6-flash"
    }
   ]
  },
  "groq": {
   "baseUrl": "https://api.groq.com/openai/v1",
   "api": "openai-completions",
   "apiKey": "$GROQ_API_KEY",
   "models": [
    {
     "id": "groq/gpt-oss-120b"
    }
   ]
  },
  "aihubmix": {
   "baseUrl": "https://aihubmix.com/v1",
   "api": "openai-completions",
   "apiKey": "$AIHUBMIX_API_KEY",
   "models": [
    {
     "id": "aihubmix/coding-glm-5.3-free"
    }
   ]
  },
  "deepapi": {
   "baseUrl": "https://api.deepapi.dev/v1",
   "api": "openai-completions",
   "apiKey": "$DEEPAPI_API_KEY",
   "models": [
    {
     "id": "deepapi/deepseek-v4.1-flash-free"
    }
   ]
  },
  "tokenrouter": {
   "baseUrl": "https://api.tokenrouter.com/v1",
   "api": "openai-completions",
   "apiKey": "$TOKENROUTER_API_KEY",
   "models": [
    {
     "id": "tokenrouter/z-ai/glm-5.3-free"
    }
   ]
  }
 }
}
JSON
exit 0
