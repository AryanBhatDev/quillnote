export interface Stats {
  n: number;
  median: number;
  p95: number;
  worst: number;
}

export function stats(values: readonly number[]): Stats {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (part: number) => sorted[Math.max(0, Math.ceil(sorted.length * part) - 1)] ?? NaN;
  return { n: sorted.length, median: at(0.5), p95: at(0.95), worst: at(1) };
}
