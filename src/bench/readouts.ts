// Pure helpers for the bench panel's numeric readouts.

export interface SampleLike {
  strain: number;
  stress: number;
}

/** Highest stress seen, MPa. */
export function peakStress(samples: SampleLike[]): number {
  let m = 0;
  for (const s of samples) if (s.stress > m) m = s.stress;
  return m;
}

/** Strain at the last sample (the end of the test is the break). */
export function strainAtBreak(samples: SampleLike[]): number {
  return samples.length ? samples[samples.length - 1].strain : 0;
}

/**
 * Stiffness estimate from the first stretch of the curve: average slope of
 * stress over strain between 15% and 45% of the strain range. Returns
 * MPa per unit strain. Guards against an empty or flat range.
 */
export function stiffnessEstimate(samples: SampleLike[]): number | null {
  if (samples.length < 2) return null;
  const maxStrain = Math.max(...samples.map((s) => s.strain));
  if (maxStrain <= 0) return null;
  const lo = 0.15 * maxStrain, hi = 0.45 * maxStrain;
  let a: SampleLike | null = null, b: SampleLike | null = null;
  for (const s of samples) {
    if (s.strain >= lo && !a) a = s;
    if (s.strain >= hi) { b = s; break; }
  }
  if (!a || !b || b.strain - a.strain <= 1e-9) return null;
  return (b.stress - a.stress) / (b.strain - a.strain);
}
