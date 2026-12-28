/** `includes` for `as const` lists: accepts any value and narrows it to the type of the list. */
export const isOneOf = <T>(list: readonly T[], value: unknown): value is T =>
  list.some((item) => item === value);

/** `Object.entries` with the keys of the object type instead of `string`. */
export const entriesOf = <K extends string, V>(record: Partial<Record<K, V>>) =>
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- Object.entries loses the key type; the values come from `record`.
  Object.entries(record) as [K, V][];

/** `key in record`, narrowed to the keys of the object. */
export const isKeyOf = <T extends object>(record: T, key: PropertyKey): key is keyof T =>
  key in record;

/** Replacement for `!`: throws if a value must exist by the data model but is missing. */
export const required = <T>(value: T | null | undefined, what: string): T => {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
};
