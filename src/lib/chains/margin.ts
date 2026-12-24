// Spare time between finishing the first chain and leaving, set by how the
// user expects to feel. Slow days need more room; that's the whole effect.
export const MARGIN_BY_ENERGY = { high: 20, medium: 45, low: 75 } as const;

export type PlanEnergy = keyof typeof MARGIN_BY_ENERGY;

export function marginFor(energy: string | null | undefined): number {
  return energy && energy in MARGIN_BY_ENERGY ? MARGIN_BY_ENERGY[energy as PlanEnergy] : MARGIN_BY_ENERGY.medium;
}
