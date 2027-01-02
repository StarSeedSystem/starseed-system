export function heapBuildMb(env: Record<string, string | undefined>): number {
  const starseedHeap = env.STARSEED_BUILD_HEAP_MB;
  if (starseedHeap !== undefined) {
    if (/^\d+$/.test(starseedHeap)) {
      const parsed = Number.parseInt(starseedHeap, 10);
      if (parsed >= 2048 && parsed <= 7168) {
        return parsed;
      }
    }
  }

  // BLD0102A (2-1-2027): con 5120 la publicación de af6f563ac9 murió por memoria («Reached heap limit», 4,6 GB ya limpios). La
  // máquina de Vercel tiene 8 GB y corre un solo proceso pesado (`cpus: 1`): con 6144 quedan 2 GB para lo que va fuera del montón.
  if (env.VERCEL === "1") {
    return 6144;
  }

  return 4096;
}