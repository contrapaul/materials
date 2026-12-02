// Bench options: sizes and exaggeration factors, shared by the bench and its panel.
// Sizes: tensile/press keep the [label, params] pairs the bench reads; the P3
// kinds carry the voxel size array directly (impact: [nx, ny, nz]; hardness:
// [nx, ny, nz]; scale: [edge in voxels]).
export const SIZES = {
  tensile: [["5 x 5 x 24 voxels", [5, 24]], ["8 x 8 x 48 voxels", [8, 48]], ["16 x 16 x 96 voxels", [16, 96]]],
  press: [["10 cubed (1,000)", [10]], ["20 cubed (8,000)", [20]], ["32 cubed (32,768)", [32]]],
  impact: [["4 x 4 x 22 voxels", [22, 4, 4]]],
  hardness: [["10 x 6 x 10 voxels", [10, 6, 10]], ["16 x 8 x 16 voxels", [16, 8, 16]]],
  scale: [["2 cm cube", [4]], ["3 cm cube", [6]], ["4 cm cube", [8]]],
  // P4 stubs (lead): one size each; the bench role fills these in.
  furnace: [["3 cm cube", [6]]],
  expansion: [["20 cm bar", [40]]],
  hotplate: [["10 cm bar", [20]]],
  multimeter: [["20 cm bar", [40, 3, 3]]],
} as const;

export const EXAGERATIONS = [1, 10, 100] as const;
