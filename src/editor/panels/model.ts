// Pure helpers for the model inspector and problems. No DOM.

export interface UnitsOption { label: string; scale: number }

export const UNITS: UnitsOption[] = [
  { label: "millimetres", scale: 0.001 },
  { label: "centimetres", scale: 0.01 },
  { label: "metres", scale: 1 },
  { label: "inches", scale: 0.0254 },
];

/** The select value for a model's scale: a units label, or "custom". */
export function unitsValue(scale: number | undefined): string {
  const s = scale ?? 1;
  const hit = UNITS.find((u) => Math.abs(u.scale - s) < 1e-9);
  return hit ? hit.label : "custom";
}

/** The scale a select value commits. "custom" needs the number input. */
export function unitsScale(label: string): number | null {
  return UNITS.find((u) => u.label === label)?.scale ?? null;
}

/** One problem row for a model, or null if it is fine. */
export function modelProblem(args: {
  id: string;
  error: string | null;
  /** Placed size, metres, or null when not known yet (loading). */
  size: [number, number, number] | null;
}): { text: string; severity: "error" | "warning" } | null {
  if (args.error) return { text: `${args.id}: model failed to load: ${args.error}`, severity: "error" };
  if (!args.size) return null;
  const across = Math.max(...args.size);
  if (across > 200 || across < 0.5) {
    return { text: `${args.id}: check units (${across.toFixed(1)} m across)`, severity: "warning" };
  }
  return null;
}
