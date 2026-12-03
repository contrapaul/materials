import type { DataNeed } from "../core/types";
import type { Material } from "../sim/materials";

// Selection data (PLAN.md section 4: cost, LCA, recyclability, food
// safety, toxicity): not simulated, read from the materials table. The data
// panel lists it and client jobs can ask for it (JobNeed with data). Pure.

export type SelectionField = "cost" | "co2" | "recyclable" | "biodegradable" | "foodContact" | "toxicity";

export interface SelectionDef {
  id: SelectionField;
  label: string;
  /** Unit for numbers; the allowed words, best first, for the rest. */
  unit?: string;
  values?: readonly string[];
}

export const SELECTION: SelectionDef[] = [
  { id: "cost", label: "Cost", unit: "$/kg" },
  { id: "co2", label: "Embodied carbon", unit: "kg CO2e/kg" },
  { id: "recyclable", label: "Recyclable", values: ["yes", "some", "no"] },
  { id: "biodegradable", label: "Biodegradable", values: ["yes", "no"] },
  { id: "foodContact", label: "Food contact", values: ["yes", "some grades", "no"] },
  { id: "toxicity", label: "Toxicity", values: ["low", "some", "high"] },
];

export const selectionDef = (id: string) => SELECTION.find((d) => d.id === id);

/** A material's value for a field. */
export function selectionValue(m: Material, id: SelectionField): number | string {
  return m[id];
}

/** Whether a value meets a data need. */
export function dataNeedMet(need: DataNeed, v: number | string): boolean {
  if (need.op === "is") return (Array.isArray(need.value) ? need.value : [need.value]).includes(String(v));
  return typeof v === "number" && (need.op === ">=" ? v >= need.value : v <= need.value);
}

/** The need as plain text after its label: "at most 3 $/kg", "yes or some". */
export function dataNeedText(need: DataNeed): string {
  if (need.op === "is") return (Array.isArray(need.value) ? need.value : [need.value]).join(" or ");
  const unit = selectionDef(need.data)?.unit;
  return `${need.op === ">=" ? "at least" : "at most"} ${need.value}${unit ? " " + unit : ""}`;
}
