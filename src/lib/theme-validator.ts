/**
 * Theme validator — pure validation of a community theme JSON file
 * against the token schema. A theme is a DTCG-shaped object whose
 * leaves are semantic token overrides: every key must be an existing
 * semantic token path, every value a valid colour (hex) or a valid
 * {reference} to a primitive or semantic token. Nothing from a theme
 * file is ever executed: values are only colour strings or
 * references, and anything else is rejected with a clear error
 * listing the bad keys.
 */

export type ThemeValidation = {
  valid: boolean;
  errors: string[];
};

type ThemeLeaf = {
  $type?: unknown;
  $value?: unknown;
  [key: string]: unknown;
};

const HEX_COLOUR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const REFERENCE = /^\{([a-z0-9]+(?:\.[a-z0-9]+)*)\}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validate a parsed theme JSON value. knownSemantic is the list of
 * semantic token paths (e.g. "color.surface.default");
 * knownReferences is every path a {reference} may point at
 * (primitive + semantic token paths).
 */
export function validateTheme(
  input: unknown,
  knownSemantic: string[],
  knownReferences: string[],
): ThemeValidation {
  const errors: string[] = [];
  const semanticSet = new Set(knownSemantic);
  const referenceSet = new Set(knownReferences);

  if (!isPlainObject(input)) {
    return { valid: false, errors: ["Theme must be a JSON object."] };
  }

  const groups = Object.entries(input).filter(([key]) => !key.startsWith("$"));
  if (groups.length === 0) {
    return { valid: false, errors: ["Theme overrides no tokens."] };
  }

  let leafCount = 0;

  function walk(node: unknown, path: string): void {
    if (!isPlainObject(node)) {
      errors.push(`Bad value at "${path}": expected an object.`);
      return;
    }
    if ("$value" in node) {
      leafCount += 1;
      const leaf = node as ThemeLeaf;
      if (leaf.$type !== undefined && leaf.$type !== "color") {
        errors.push(
          `Bad type at "${path}": expected "color", got ${JSON.stringify(leaf.$type)}.`,
        );
      }
      if (!semanticSet.has(path)) {
        errors.push(`Unknown token "${path}": not a semantic token.`);
        return;
      }
      const value = leaf.$value;
      if (typeof value !== "string") {
        errors.push(
          `Bad value at "${path}": expected a colour string, got ${JSON.stringify(value)}.`,
        );
        return;
      }
      const ref = REFERENCE.exec(value);
      if (ref) {
        if (!referenceSet.has(ref[1])) {
          errors.push(
            `Bad reference at "${path}": "{${ref[1]}}" is not a known token.`,
          );
        }
        return;
      }
      if (!HEX_COLOUR.test(value)) {
        errors.push(
          `Bad colour at "${path}": "${value}" is not a hex colour or {reference}.`,
        );
      }
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith("$")) continue;
      walk(child, path ? `${path}.${key}` : key);
    }
  }

  for (const [key, group] of groups) {
    walk(group, key);
  }

  if (leafCount === 0) {
    errors.push("Theme overrides no tokens.");
  }

  return { valid: errors.length === 0, errors };
}
