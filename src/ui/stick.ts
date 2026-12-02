// Left-half touch stick: clamp a drag to the radius and return a -1..1 vector
// (x right, y forward). Pure.

export interface StickVec { x: number; y: number }

export function stickVector(dx: number, dy: number, radius: number): StickVec {
  if (radius <= 0 || (dx === 0 && dy === 0)) return { x: 0, y: 0 };
  const len = Math.hypot(dx, dy);
  const m = Math.min(1, len / radius);
  return { x: (dx / len) * m, y: (dy / len) * m };
}
