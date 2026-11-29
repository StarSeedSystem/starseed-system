/**
 * Generador de números aleatorios con semilla determinista.
 * Basado en xorshift32 para reproducibilidad total entre ejecuciones.
 */
export class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
    if (this.state === 0) this.state = 0x9e3779b9;
  }

  next(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state;
  }

  nextFloat(): number {
    return (this.next() >>> 0) / 0xffffffff;
  }

  nextInt(max: number): number {
    return Math.floor(this.nextFloat() * max);
  }

  nextRange(min: number, max: number): number {
    return min + this.nextInt(max - min + 1);
  }

  shuffle<T>(array: T[]): T[] {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  pickOne<T>(array: T[]): T {
    return array[this.nextInt(array.length)];
  }

  nextBoolean(probability = 0.5): boolean {
    return this.nextFloat() < probability;
  }
}