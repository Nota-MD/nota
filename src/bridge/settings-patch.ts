import type { Settings } from "./types-app-settings";

/**
 * Recursive partial used by the backend settings patch command. Nested
 * objects merge field by field; arrays and scalars replace the stored value.
 */
export type DeepPartial<T> = T extends
  | string
  | number
  | boolean
  | bigint
  | symbol
  | null
  | undefined
  ? T
  : T extends readonly unknown[]
    ? T
    : T extends object
      ? { [K in keyof T]?: DeepPartial<T[K]> }
      : T;

export type SettingsPatch = DeepPartial<Settings>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function mergeSettingsPatch<T>(base: T, patch: DeepPartial<T>): T {
  if (!isRecord(base) || !isRecord(patch)) {
    return (patch === undefined ? base : patch) as T;
  }
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const previous = result[key];
    result[key] =
      isRecord(previous) && isRecord(value)
        ? mergeSettingsPatch(previous, value as DeepPartial<Record<string, unknown>>)
        : value;
  }
  return result as T;
}
