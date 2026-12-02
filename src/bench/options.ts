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
  container: [["4 cm box", [8, 10, 8]]],
} as const;

export const EXAGERATIONS = [1, 10, 100] as const;

// Furnace temperature settings, C.
export const FURNACE_TEMPS = [300, 500, 800, 1100, 1600] as const;
export const DEFAULT_FURNACE_T = 800;
