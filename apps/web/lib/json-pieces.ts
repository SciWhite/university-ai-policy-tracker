/** The text of `JSON.stringify(value)`, piece by piece. */
export function* jsonPieces(value: unknown, depth = 4): Generator<string> {
  if (depth === 0 || !value || typeof value !== "object" || ("toJSON" in value && typeof value.toJSON === "function")) {
    yield JSON.stringify(value) ?? "null";
    return;
  }
  let first = true;
  if (Array.isArray(value)) {
    yield "[";
    for (const item of value) {
      if (!first) yield ",";
      first = false;
      yield* jsonPieces(item, depth - 1);
    }
    yield "]";
    return;
  }
  yield "{";
  // Object.entries would eagerly evaluate every school getter before the first yield.
  for (const key of Object.keys(value)) {
    const item = (value as Record<string, unknown>)[key];
    if (item === undefined || typeof item === "function" || typeof item === "symbol") continue;
    yield `${first ? "" : ","}${JSON.stringify(key)}:`;
    first = false;
    yield* jsonPieces(item, depth - 1);
  }
  yield "}";
}
