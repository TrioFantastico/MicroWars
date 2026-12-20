/** Yan yana count buton için merkez x'leri (center etrafında, aralık spacing). */
export function buttonRowX(count: number, center: number, spacing: number): number[] {
  return Array.from({ length: count }, (_, i) => center + (i - (count - 1) / 2) * spacing);
}
