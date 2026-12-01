import { serializerCompiler } from 'fastify-type-provider-zod';

// eslint-disable-next-line no-restricted-syntax -- durchläuft beliebige Antwortwerte rekursiv.
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));

/** Paths of fields in `input` that serialization left out; undefined values do not count. */
// eslint-disable-next-line no-restricted-syntax -- durchläuft beliebige Antwortwerte rekursiv.
export const droppedFields = (input: unknown, output: unknown, path = '$'): string[] => {
  if (Array.isArray(input)) {
    return Array.isArray(output)
      ? input.flatMap((item, index) => droppedFields(item, output[index], `${path}[${index}]`))
      : [];
  }
  if (!isPlainObject(input) || !isPlainObject(output)) return [];
  return Object.entries(input).flatMap(([key, value]) => {
    if (value === undefined) return [];
    return key in output ? droppedFields(value, output[key], `${path}.${key}`) : [`${path}.${key}`];
  });
};

/**
 * For tests: a field outside the response schema fails the request instead of being dropped, so
 * a service and its contract cannot drift apart unnoticed. Production keeps dropping silently.
 */
export const strictSerializerCompiler: typeof serializerCompiler = (route) => {
  const serialize = serializerCompiler(route);
  return (data) => {
    const json = serialize(data);
    const dropped = droppedFields(data, JSON.parse(json));
    if (dropped.length > 0) {
      throw new Error(
        `${route.method} ${route.url} sends fields outside its response schema: ${dropped.slice(0, 5).join(', ')}`
      );
    }
    return json;
  };
};
