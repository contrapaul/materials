// Pure stress-strain graph scaling. The panel draws; this computes.

export interface GraphWindow {
  maxStrain: number;
  maxStress: number;
}

export interface GraphSample {
  strain: number;
  stress: number;
}

/** Axis bounds with a small floor so the graph never divides by zero. */
export function graphWindow(samples: GraphSample[]): GraphWindow {
  let maxStrain = 1e-6, maxStress = 1e-6;
  for (const s of samples) {
    if (s.strain > maxStrain) maxStrain = s.strain;
    if (s.stress > maxStress) maxStress = s.stress;
  }
  return { maxStrain, maxStress };
}

/** Maps a sample to a pixel point inside padded canvas bounds (0..W px). */
export function graphPoint(
  s: GraphSample,
  w: GraphWindow,
  width: number,
  height: number,
  pad: number,
): [number, number] {
  const x = pad + (s.strain / w.maxStrain) * (width - pad - 10);
  const y = height - pad - (Math.max(0, s.stress) / w.maxStress) * (height - pad - 10);
  return [x, y];
}
