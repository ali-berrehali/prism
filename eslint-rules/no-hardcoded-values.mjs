/**
 * Local ESLint plugin: prism/no-hardcoded-values.
 *
 * Design tokens are the only source of colour and size in Prism.
 * This rule bans the two escape hatches in component and page files:
 *
 *  1. Hardcoded hex colours — any string (or template) literal matching
 *     #[0-9a-fA-F]{3,8}, wherever it appears: style props, plain
 *     constants, arrays. Use a token instead, e.g. a Tailwind utility
 *     mapped in globals.css, or `var(--color-...)` in a style object.
 *  2. Hardcoded px values — (a) inside JSX `style` objects, where a
 *     string value contains a px length (`style={{ width: "16px" }}`),
 *     and (b) Tailwind arbitrary values in class names
 *     (`text-[13px]`). Use the token-based scale instead
 *     (Tailwind spacing/text utilities).
 *
 * Scope (see eslint.config.mjs): src/components/ and src/app/ .tsx
 * files, except *.stories.tsx — stories are examples and may show a
 * literal value deliberately. Generated files are out of scope by
 * construction: src/app/tokens.css is CSS, not linted by this rule,
 * and build outputs are ignored. Test files are not in the `files`
 * glob, so they are out of scope too.
 */

const HEX_PATTERN = /#[0-9a-fA-F]{3,8}\b/;
const PX_LENGTH_PATTERN = /\b\d+(\.\d+)?px\b/;
const PX_ARBITRARY_PATTERN = /\[[^\]]*\d+(\.\d+)?px[^\]]*\]/;

export const noHardcodedValues = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow hardcoded hex colours and px values in component/page files; use design tokens instead.",
    },
    schema: [],
    messages: {
      hex: "Hardcoded hex colour '{{value}}' — use a design token (a token-mapped Tailwind utility, or var(--color-...) in a style object) instead.",
      pxStyle:
        "Hardcoded px value '{{value}}' in a style object — use a token-based size (Tailwind spacing/text scale) instead.",
      pxArbitrary:
        "Arbitrary px value in a class name ('{{value}}') — use a token-based Tailwind utility instead.",
    },
  },
  create(context) {
    /**
     * Walk a style-attribute value AST and report any string literal
     * that contains a px length.
     */
    function checkStyleNode(node, seen = new Set()) {
      if (!node || typeof node !== "object" || seen.has(node)) return;
      seen.add(node);
      if (node.type === "Literal" && typeof node.value === "string") {
        const match = node.value.match(PX_LENGTH_PATTERN);
        if (match) {
          context.report({ node, messageId: "pxStyle", data: { value: match[0] } });
        }
        return;
      }
      if (node.type === "TemplateLiteral") {
        for (const quasi of node.quasis) {
          const text = quasi.value.cooked ?? quasi.value.raw;
          const match = text.match(PX_LENGTH_PATTERN);
          if (match) {
            context.report({ node: quasi, messageId: "pxStyle", data: { value: match[0] } });
          }
        }
        return;
      }
      for (const [key, value] of Object.entries(node)) {
        if (key === "parent") continue;
        if (Array.isArray(value)) value.forEach((child) => checkStyleNode(child, seen));
        else if (value && typeof value === "object" && "type" in value) checkStyleNode(value, seen);
      }
    }

    function checkString(node, value) {
      const hex = value.match(HEX_PATTERN);
      if (hex) {
        context.report({ node, messageId: "hex", data: { value: hex[0] } });
        return;
      }
      const arbitrary = value.match(PX_ARBITRARY_PATTERN);
      if (arbitrary) {
        context.report({ node, messageId: "pxArbitrary", data: { value: arbitrary[0] } });
      }
    }

    return {
      Literal(node) {
        if (typeof node.value !== "string") return;
        checkString(node, node.value);
      },
      TemplateLiteral(node) {
        for (const quasi of node.quasis) {
          checkString(quasi, quasi.value.cooked ?? quasi.value.raw);
        }
        const joined = node.quasis.map((q) => q.value.cooked ?? q.value.raw).join("�");
        const arbitrary = joined.match(PX_ARBITRARY_PATTERN);
        if (arbitrary && !node.quasis.some((q) => PX_ARBITRARY_PATTERN.test(q.value.cooked ?? q.value.raw))) {
          context.report({ node, messageId: "pxArbitrary", data: { value: arbitrary[0] } });
        }
      },
      JSXAttribute(node) {
        if (node.name?.name !== "style") return;
        checkStyleNode(node.value);
      },
    };
  },
};

export const prismPlugin = {
  rules: {
    "no-hardcoded-values": noHardcodedValues,
  },
};
