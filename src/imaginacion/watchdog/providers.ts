// src/imaginacion/watchdog/providers.ts
export type Provider = {
  id: string;
  name: string;
  endpoint: string;
};

export const PROVIDERS: Provider[] = [
  { id: 'nvidia/nemotron-3-ultra:free', name: 'nemotron-ultra', endpoint: 'https://openrouter.ai/api/v1' },
  { id: 'nvidia/nemotron-3-super:free', name: 'nemotron-super', endpoint: 'https://openrouter.ai/api/v1' },
  { id: 'huggingfaceh4/zephyr-7b-beta:free', name: 'hy3', endpoint: 'https://openrouter.ai/api/v1' },
  { id: 'laguna/luna-7b:free', name: 'laguna-xs', endpoint: 'https://openrouter.ai/api/v1' },
  { id: 'nvidia/nano-9b:free', name: 'nano-9b', endpoint: 'https://openrouter.ai/api/v1' },
  { id: 'zai/glm-5.3:free', name: 'glm-5.3', endpoint: 'https://openrouter.ai/api/v1' },
  { id: 'moonshotai/kimi-k3:free', name: 'kimi-k3', endpoint: 'https://openrouter.ai/api/v1' },
  { id: 'deepseek/deepseek-v4-flash:free', name: 'deepseek-v4-flash', endpoint: 'https://openrouter.ai/api/v1' },
];

export async function checkHealth(provider: Provider, timeoutMs: number): Promise<boolean> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${provider.endpoint}/models`, {
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
      signal: controller.signal,
    });
    clearTimeout(id);
    return res.ok && (res.status !== 429 && res.status !== 402);
  } catch {
    clearTimeout(id);
    return false;
  }
}

export async function getHealthyProviders(timeoutMs: number): Promise<Provider[]> {
  const results = await Promise.all(PROVIDERS.map(p => checkHealth(p, timeoutMs).then(ok => ok ? p : null)));
  return results.filter((p): p is Provider => p !== null);
}
