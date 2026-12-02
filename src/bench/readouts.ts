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

/** Strain where the stress first falls below a tenth of the peak after
 *  the peak, or null while the specimen still carries load. */
export function strainAtBreak(samples: SampleLike[]): number | null {
  const peak = peakStress(samples);
  if (peak <= 0) return null;
  let seenPeak = false;
  for (const s of samples) {
    if (s.stress >= peak) seenPeak = true;
    else if (seenPeak && s.stress < 0.1 * peak) return s.strain;
  }
  return null;
}

/**
 * Stiffness (Young's modulus) estimate, MPa per unit strain: a least-squares
 * slope through the origin over the samples below 40% of the peak stress,
 * where every material in the table is still elastic. Null until there are
 * at least two such samples with strain above zero.
 */
export function stiffnessEstimate(samples: SampleLike[]): number | null {
  const limit = 0.4 * peakStress(samples);
  let sxy = 0, sxx = 0, count = 0;
  for (const s of samples) {
    if (s.stress > limit) break;
    if (s.strain <= 0) continue;
    sxy += s.strain * s.stress;
    sxx += s.strain * s.strain;
    count++;
  }
  return count >= 2 && sxx > 0 ? sxy / sxx : null;
}
