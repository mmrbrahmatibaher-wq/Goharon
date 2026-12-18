/** ISO ID-1 card, and a passport bio page, as width / height. */
export const DOCUMENT_ASPECT = {
  id_card: 85.6 / 53.98,
  passport: 125 / 88,
} as const;

export type DocumentKind = keyof typeof DOCUMENT_ASPECT;

export function grayFromRgba(data: Uint8ClampedArray): Float32Array {
  const gray = new Float32Array(data.length / 4);
  for (let i = 0; i < gray.length; i += 1) {
    const o = i * 4;
    gray[i] = data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114;
  }
  return gray;
}

/** Variance of a 4-neighbour Laplacian. Blurry text collapses toward zero. */
export function laplacianVariance(gray: Float32Array, width: number, height: number): number {
  if (width < 3 || height < 3 || gray.length < width * height) return 0;
  let sum = 0;
  let sum2 = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const lap = gray[i - width] + gray[i - 1] + gray[i + 1] + gray[i + width] - 4 * gray[i];
      sum += lap;
      sum2 += lap * lap;
      n += 1;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sum2 / n - mean * mean;
}

export function looksReadable(rgba: Uint8ClampedArray, width: number, height: number): boolean {
  return laplacianVariance(grayFromRgba(rgba), width, height) >= 45;
}
