// Bench options: sizes and exaggeration factors, shared by the bench and its panel.

export const SIZES = {
  tensile: [["5 x 5 x 24 voxels", [5, 24]], ["8 x 8 x 48 voxels", [8, 48]], ["16 x 16 x 96 voxels", [16, 96]]],
  press: [["10 cubed (1,000)", [10]], ["20 cubed (8,000)", [20]], ["32 cubed (32,768)", [32]]],
  impact: [["4 x 4 x 22 voxels", [1]]],
  hardness: [["10 x 6 x 10 voxels", [1]]],
  scale: [["3 cm cube", [6]]],
} as const;

export const EXAGERATIONS = [1, 10, 100] as const;
