import { Provider, getHealthyProviders } from "./providers";

let currentIndex = 0;
let healthy: Provider[] = [];
let timer: NodeJS.Timeout | null = null;

const INTERVAL_MS = Number(process.env.WATCHDOG_INTERVAL_MS) || 60_000;
const HEALTH_TIMEOUT_MS = Number(process.env.HEALTH_TIMEOUT_MS) || 5_000;

export async function refreshHealthy(): Promise<void> {
  healthy = await getHealthyProviders(HEALTH_TIMEOUT_MS);
  if (healthy.length === 0) {
    console.warn("[watchdog] No healthy providers, retrying in 30s");
    setTimeout(refreshHealthy, 30_000);
  } else {
    currentIndex = 0;
  }
}

export function getNextProvider(): Provider | null {
  if (healthy.length === 0) return null;
  const provider = healthy[currentIndex];
  currentIndex = (currentIndex + 1) % healthy.length;
  return provider;
}

export function startWatchdog(): void {
  refreshHealthy();
  timer = setInterval(refreshHealthy, INTERVAL_MS);
}

export function stopWatchdog(): void {
  if (timer) clearInterval(timer);
}