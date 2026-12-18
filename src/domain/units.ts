export type WeightUnit = "kg" | "lb";

const LB_PER_KG = 2.2046226218;

export const kgToLb = (kg: number) => kg * LB_PER_KG;
export const lbToKg = (lb: number) => lb / LB_PER_KG;

export function toKg(value: number, unit: WeightUnit): number {
  return unit === "kg" ? value : lbToKg(value);
}

export function fromKg(kg: number, unit: WeightUnit): number {
  return unit === "kg" ? kg : kgToLb(kg);
}

/** Display weight rounded to one decimal place, with no trailing zero. */
export function displayWeight(kg: number, unit: WeightUnit): string {
  const v = Math.round(fromKg(kg, unit) * 10) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
