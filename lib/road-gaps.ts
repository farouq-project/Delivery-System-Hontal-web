type LatLng = [number, number];

/** Gaps shorter than this between a stop and its street line are not drawn. */
export const MIN_GAP_M = 20;

/**
 * Closest point on the street line to a stop, with the distance in metres. Uses a flat
 * projection — accurate enough over the few hundred metres that matter here.
 */
export function closestOnLine(p: LatLng, parts: LatLng[][]): { point: LatLng; meters: number } | null {
  const kx = 111_320 * Math.cos((p[0] * Math.PI) / 180);
  const ky = 110_540;
  let best: { point: LatLng; meters: number } | null = null;
  for (const part of parts) {
    for (let i = 1; i < part.length; i++) {
      const [ay, ax] = [(part[i - 1][0] - p[0]) * ky, (part[i - 1][1] - p[1]) * kx];
      const [by, bx] = [(part[i][0] - p[0]) * ky, (part[i][1] - p[1]) * kx];
      const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = len2 ? Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / len2)) : 0;
      const [x, y] = [ax + t * (bx - ax), ay + t * (by - ay)];
      const meters = Math.hypot(x, y);
      if (!best || meters < best.meters) best = { point: [p[0] + y / ky, p[1] + x / kx], meters };
    }
  }
  return best;
}

/** Dotted last stretches from the street line to stops it cannot reach (e.g. inside gated clusters). */
export function gapLines(points: LatLng[], road: LatLng[][]): LatLng[][] {
  const out: LatLng[][] = [];
  for (const p of points) {
    const near = closestOnLine(p, road);
    if (near && near.meters > MIN_GAP_M) out.push([near.point, p]);
  }
  return out;
}
