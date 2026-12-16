import beams from "../../data/beams.json";
import { BEAM_SECTIONS, sectionProperties } from "../sim/bend";
import mechanisms from "../../data/mechanisms.json";
import { MECHANISMS } from "../sim/mechanisms";
import { HELMET } from "../sim/helmet";
import { VEHICLE } from "../sim/vehicle";
import { FURNITURE } from "../sim/furniture";
import { BRIDGE_DESIGNS, BRIDGE_LOADS, BUILDER, DEFAULT_BRIDGE_LOAD, RISING } from "../sim/bridge";
// Bench options: sizes and exaggeration factors, shared by the bench and its panel.
// Sizes: tensile/press keep the [label, params] pairs the bench reads; the P3
// kinds carry the voxel size array directly (impact: [nx, ny, nz]; hardness:
// [nx, ny, nz]; scale: [edge in voxels]); the P4 kinds carry voxel counts at h 0.005.
export const SIZES = {
  tensile: [["5 x 5 x 24 voxels", [5, 24]], ["8 x 8 x 48 voxels", [8, 48]], ["16 x 16 x 96 voxels", [16, 96]]],
  press: [["10 cubed (1,000)", [10]], ["20 cubed (8,000)", [20]], ["32 cubed (32,768)", [32]]],
  impact: [["4 x 4 x 22 voxels", [22, 4, 4]]],
  hardness: [["10 x 6 x 10 voxels", [10, 6, 10]], ["16 x 8 x 16 voxels", [16, 8, 16]]],
  scale: [["2 cm cube", [4]], ["3 cm cube", [6]], ["4 cm cube", [8]]],
  // P4 heat rigs (h 0.005 each).
  furnace: [["2 cm cube", [4]], ["3 cm cube", [6]]],
  expansion: [["10 cm bar", [20]], ["20 cm bar", [40]]],
  hotplate: [["5 cm bar", [10]], ["10 cm bar", [20]]],
  multimeter: [["10 cm bar, 1 cm square", [20, 2, 2]], ["20 cm bar, 1 cm square", [40, 2, 2]], ["20 cm bar, 2 cm square", [40, 4, 4]]],
  // P5 stubs (lead): one size each; the bench role fills these in.
  testbed: [["16 cm bed", [16, 8]]],
  drop: [["5 cm plate", [20, 2, 8]]],
  // Sheet thickness in voxels of 1 mm (P11); the sheet is 4 cm square.
  projectile: [["1 mm sheet", [1]], ["2 mm sheet", [2]], ["3 mm sheet", [3]], ["4 mm sheet", [4]]],
  container: [["4 cm box", [8, 10, 8]]],
  // P6 stubs (lead): one size each; the bench role fills these in.
  layup: [["8 x 4 mm coupon", [8, 24, 4]]],
  smart: [["one size", [1]]],
  // The bending bench has one span; its Section select picks the beam.
  bend: [["16 cm span", [32]]],
  // The mechanisms bench has no size; its Mechanism select picks the rig.
  mechanism: [["one size", [1]]],
  // The bridge has one span; its Design select picks the bridge.
  bridge: [["48 cm span", [96]]],
  // The helmet has one head size; its liner thickness is its own select.
  helmet: [["one size", [1]]],
  // One car; its sheet thicknesses are their own selects.
  vehicle: [["one size", [1]]],
  furniture: [["one size", [1]]],
} as const;

export const EXAGERATIONS = [1, 10, 100] as const;

// Furnace temperature settings, C.
export const FURNACE_TEMPS = [300, 500, 800, 1100, 1600] as const;
export const DEFAULT_FURNACE_T = 800;
/** Hot plate temperatures, C (P11). At or above a bar's melting point the
 *  bar melts on the plate and the run gives no conductivity. */
export const HOTPLATE_TEMPS = [100, 200, 400, 700, 1000, 1400] as const;
export const DEFAULT_HOTPLATE_T = 100;

// P5 per-kind option lists.
import { CONTENTS } from "../sim/container";
import { FOUNDATIONS, LAYUPS, type Layup } from "../sim/experiments";
import { materialByName } from "../sim/materials";
import { SMART, type Behaviour } from "../sim/smart";
import { SCRATCH } from "../sim/scratch";

// Hardness bench test select: the indenter, or the scratch stylus at a load
// (load null: indent).
export const HARDNESS_TESTS: { label: string; load: number | null }[] = [
  { label: "indent", load: null },
  ...SCRATCH.choices.map((c) => ({ label: `scratch, ${c.label}`, load: c.load })),
];
export const DEFAULT_HARDNESS_TEST = 0;

export const TESTBED_FOUNDATIONS: { id: string; label: string }[] = [
  { id: "sand", label: "sand" },
  { id: "clay", label: "soft clay" },
  { id: "slab", label: "concrete slab on sand" },
  { id: "raft", label: "oak raft on sand" },
  { id: "bedrock", label: "bedrock" },
];
export const TESTBED_PRESSURES = [50, 150, 400, 4000] as const;
export const DEFAULT_TESTBED_FOUNDATION = "sand";
export const DEFAULT_TESTBED_PRESSURE = 150;

export const DROP_HEIGHTS = [0.1, 0.5, 1, 2] as const;
export const DROP_MASSES = [1, 5] as const;
export const DEFAULT_DROP_HEIGHT = 0.5;
export const DEFAULT_DROP_MASS = 1;

/** Projectile bench (P11): balls (radius in 1 mm voxels, mass in kg; steel
 *  bearings at 7850 kg/m3) and arrival speeds in m/s. */
export const PROJECTILE_BALLS = [
  { label: "6 mm steel ball", radius: 3, mass: 0.00089 },
  { label: "12 mm steel ball", radius: 6, mass: 0.0071 },
  { label: "20 mm steel ball", radius: 10, mass: 0.0329 },
] as const;
export const DEFAULT_PROJECTILE_BALL = 1;
export const PROJECTILE_SPEEDS = [5, 10, 20, 50, 100] as const;
export const DEFAULT_PROJECTILE_SPEED = 10;

export const CONTAINER_CONTENTS = CONTENTS.map((c) => ({ id: c.id, label: c.name }));
export const DEFAULT_CONTAINER_CONTENTS = "acid";

export { FOUNDATIONS };

// P6 lay-up options: fibre select (carbon, glass, none) and lay-up select.
export const LAYUP_FIBRES: { id: number; label: string }[] = [
  { id: materialByName("carbon fibre").id, label: "carbon fibre" },
  { id: materialByName("glass fibre").id, label: "glass fibre" },
  { id: 0, label: "none (plain epoxy)" },
];
export const DEFAULT_LAYUP_FIBRE = LAYUP_FIBRES[0]!.id;

export const LAYUP_CHOICES = Object.keys(LAYUPS) as Layup[];
export const DEFAULT_LAYUP: Layup = "0";

// P6 smart options: behaviour, then its materials and choices.
export const SMART_BEHAVIOURS: { id: Behaviour; label: string }[] = [
  { id: "piezo", label: "piezoelectric" },
  { id: "shapeMemory", label: "shape memory alloy" },
  { id: "photochromic", label: "photochromic" },
  { id: "mrFluid", label: "MR fluid" },
  { id: "erFluid", label: "ER fluid" },
  { id: "thermoelectric", label: "thermoelectric" },
];
export const DEFAULT_SMART_BEHAVIOUR: Behaviour = "piezo";

export function smartMaterials(behaviour: Behaviour): string[] {
  return SMART[behaviour].materials;
}
export function smartChoices(behaviour: Behaviour) {
  return SMART[behaviour].choices.map((c) => c.label);
}
export function smartDefaultChoice(behaviour: Behaviour): number {
  return SMART[behaviour].default;
}

// Bending bench (HL structures): beam sections and working loads, from data/beams.json.
export const BEAM_CHOICES = BEAM_SECTIONS.map((s) => {
  const p = sectionProperties(s, beams.h);
  return `${s.label}, ${fmtMm(p.width)} x ${fmtMm(p.depth)} mm`;
});
export const WORKING_LOADS: readonly number[] = beams.workingLoads;
export const DEFAULT_WORKING_LOAD: number = beams.defaultWorkingLoad;
function fmtMm(m: number) {
  return Number((m * 1000).toPrecision(3)).toString();
}

// Mechanisms bench (HL mechanical systems), from data/mechanisms.json.
export const MECHANISM_CHOICES = MECHANISMS.map((m) => m.label);
export const MECHANISM_LOADS: readonly number[] = mechanisms.loads;
export const DEFAULT_MECHANISM_LOAD: number = mechanisms.defaultLoad;

// Helmet scene, from data/helmet.json.
export const HELMET_LINERS: readonly string[] = HELMET.liners;
export const DEFAULT_HELMET_LINER = HELMET.defaultLiner;
/** Liner thickness in voxels, with its label in mm. */
export const HELMET_THICKNESSES = HELMET.thicknesses.map((t) => ({ t, label: `${t * HELMET.h * 1000} mm` }));
export const DEFAULT_HELMET_THICKNESS = HELMET.defaultThickness;
export const HELMET_HEIGHTS: readonly number[] = HELMET.heights;
export const DEFAULT_HELMET_HEIGHT = HELMET.defaultHeight;

// Vehicle scene, from data/vehicle.json: sheet thicknesses in mm, speeds in km/h.
export const VEHICLE_FRONTS: readonly number[] = VEHICLE.fronts;
export const DEFAULT_VEHICLE_FRONT = VEHICLE.defaultFront;
export const VEHICLE_CABINS: readonly number[] = VEHICLE.cabins;
export const DEFAULT_VEHICLE_CABIN = VEHICLE.defaultCabin;
export const VEHICLE_SPEEDS: readonly number[] = VEHICLE.speeds;
export const DEFAULT_VEHICLE_SPEED = VEHICLE.defaultSpeed;

// Furniture scene, from data/furniture.json: the panel's selects, with the
// load "rising" as RISING_LOAD like the bridge's.
export interface ChairChoice { design: number; thickness: number; joint: number; move: number; load: number }
export const DEFAULT_CHAIR: ChairChoice = {
  design: FURNITURE.defaultDesign, thickness: FURNITURE.defaultThickness, joint: FURNITURE.defaultJoint,
  move: FURNITURE.defaultMove, load: FURNITURE.defaultLoad,
};
const labels = (list: readonly { label: string }[]): [string, number][] => list.map((x, i) => [x.label, i]);
export const CHAIR_SELECTS: { name: string; key: keyof ChairChoice; options: () => [string, number][] }[] = [
  { name: "Design", key: "design", options: () => labels(FURNITURE.designs) },
  { name: "Leg thickness", key: "thickness", options: () => FURNITURE.thicknesses.map((t) => [`${t * FURNITURE.h * 1000} mm`, t]) },
  { name: "Joints", key: "joint", options: () => labels(FURNITURE.joints) },
  { name: "Sitter", key: "load", options: () => [...FURNITURE.loads.map((kg): [string, number] => [`${kg} kg`, kg]), [FURNITURE.rising.label, RISING_LOAD]] },
  { name: "Sitter does", key: "move", options: () => labels(FURNITURE.moves) },
];

// Bridge scene, from data/bridges.json.
// The last choice is the student's own design from the builder.
export const BRIDGE_CHOICES = [...BRIDGE_DESIGNS.map((d) => d.label), BUILDER.label];
export const BUILT_DESIGN = BRIDGE_DESIGNS.length;
/** The Load select's value for the load that rises until the bridge breaks. */
export const RISING_LOAD = 0;
export const RISING_LABEL = RISING.label;
export { BRIDGE_LOADS, DEFAULT_BRIDGE_LOAD };
