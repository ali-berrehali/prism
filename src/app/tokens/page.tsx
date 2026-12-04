"use client";

import { useMemo, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  PRIMITIVE_COLORS,
  SEMANTIC_COLORS,
  DIMENSIONS,
  type TokenEntry,
} from "@/lib/tokens";

/**
 * Token Studio — the living documentation of every token. Reads the
 * DTCG JSON sources directly, so the page can never drift from the
 * source of truth. Primitive colours show swatches; semantic colours
 * show the resolved value and the reference they alias. The search
 * narrows every table at once, matching token path and value.
 */

function ColorRow({ token }: { token: TokenEntry }) {
  return (
    <tr className="border-t border-line">
      <td className="py-2 pr-4">
        <span
          aria-hidden="true"
          className="inline-block h-6 w-6 rounded border border-line align-middle"
          style={{ backgroundColor: token.value }}
        />
      </td>
      <td className="py-2 pr-4 font-mono text-sm">{token.path}</td>
      <td className="py-2 pr-4 font-mono text-sm text-ink-muted">
        {token.value}
      </td>
      <td className="py-2">
        <CopyButton value={token.value} />
      </td>
    </tr>
  );
}

function DimensionRow({ token }: { token: TokenEntry }) {
  const px = Number.parseInt(token.value, 10);
  return (
    <tr className="border-t border-line">
      <td className="py-2 pr-4 font-mono text-sm">{token.path}</td>
      <td className="py-2 pr-4">
        <span
          aria-hidden="true"
          className="inline-block h-4 rounded-sm bg-brand"
          style={{ width: `${Math.max(px, 2)}px` }}
        />
      </td>
      <td className="py-2 pr-4 font-mono text-sm text-ink-muted">
        {token.value}
      </td>
      <td className="py-2">
        <CopyButton value={token.value} />
      </td>
    </tr>
  );
}

/** Case-insensitive match against a token's path and value. */
function matchesToken(token: TokenEntry, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    token.path.toLowerCase().includes(needle) ||
    token.value.toLowerCase().includes(needle)
  );
}

export default function TokensPage() {
  const [query, setQuery] = useState("");

  const colorPrimitives = PRIMITIVE_COLORS.filter((t) => t.type === "color");
  const dimensions = DIMENSIONS.filter((t) => t.type === "dimension");
  const fontSizes = DIMENSIONS.filter(
    (t) => t.type === "dimension" && t.path.startsWith("font.size"),
  );
  const spacing = dimensions.filter((t) => t.path.startsWith("spacing"));

  const filtered = useMemo(() => {
    return {
      colorPrimitives: colorPrimitives.filter((t) => matchesToken(t, query)),
      semanticColors: SEMANTIC_COLORS.filter((t) => matchesToken(t, query)),
      spacing: spacing.filter((t) => matchesToken(t, query)),
      fontSizes: fontSizes.filter((t) => matchesToken(t, query)),
    };
    // The source arrays are module-level constants; only the query changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const totalCount =
    colorPrimitives.length +
    SEMANTIC_COLORS.length +
    spacing.length +
    fontSizes.length;
  const matchCount =
    filtered.colorPrimitives.length +
    filtered.semanticColors.length +
    filtered.spacing.length +
    filtered.fontSizes.length;

  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Token Studio</h1>
        <p className="text-lg text-ink-muted">
          Every token, live from <code>tokens/</code>. Change a value in the
          JSON, run <code>npm run tokens</code>, and this page and the whole
          product update.
        </p>
      </header>

      <div role="search" className="flex flex-col gap-3">
        <Input
          label="Search tokens"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by token name or value"
          hint="Matches token names and values across all four tables."
        />
        <p aria-live="polite" className="text-sm">
          <Badge tone="info">
            {matchCount} of {totalCount} tokens
          </Badge>
        </p>
      </div>

      <section aria-labelledby="primitive-colors" className="flex flex-col gap-4">
        <h2 id="primitive-colors" className="text-xl font-semibold">
          Primitive colours ({colorPrimitives.length})
        </h2>
        <Card>
          <table className="w-full text-left">
            <thead>
              <tr className="text-sm text-ink-muted">
                <th scope="col" className="py-2 pr-4 font-medium">Swatch</th>
                <th scope="col" className="py-2 pr-4 font-medium">Token</th>
                <th scope="col" className="py-2 pr-4 font-medium">Value</th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">Copy</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.colorPrimitives.map((token) => (
                <ColorRow key={token.path} token={token} />
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section aria-labelledby="semantic-colors" className="flex flex-col gap-4">
        <h2 id="semantic-colors" className="text-xl font-semibold">
          Semantic colours ({SEMANTIC_COLORS.length})
        </h2>
        <p className="text-ink-muted">
          Aliases over primitives. These are the only colours components are
          allowed to use — and the layer themes override.
        </p>
        <Card>
          <table className="w-full text-left">
            <thead>
              <tr className="text-sm text-ink-muted">
                <th scope="col" className="py-2 pr-4 font-medium">Swatch</th>
                <th scope="col" className="py-2 pr-4 font-medium">Token</th>
                <th scope="col" className="py-2 pr-4 font-medium">Value</th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">Copy</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.semanticColors.map((token) => (
                <ColorRow key={token.path} token={token} />
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section aria-labelledby="spacing" className="flex flex-col gap-4">
        <h2 id="spacing" className="text-xl font-semibold">
          Spacing ({spacing.length})
        </h2>
        <Card>
          <table className="w-full text-left">
            <thead>
              <tr className="text-sm text-ink-muted">
                <th scope="col" className="py-2 pr-4 font-medium">Token</th>
                <th scope="col" className="py-2 pr-4 font-medium">Scale</th>
                <th scope="col" className="py-2 pr-4 font-medium">Value</th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">Copy</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.spacing.map((token) => (
                <DimensionRow key={token.path} token={token} />
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section aria-labelledby="type-scale" className="flex flex-col gap-4">
        <h2 id="type-scale" className="text-xl font-semibold">
          Type scale ({fontSizes.length})
        </h2>
        <Card>
          <table className="w-full text-left">
            <thead>
              <tr className="text-sm text-ink-muted">
                <th scope="col" className="py-2 pr-4 font-medium">Token</th>
                <th scope="col" className="py-2 pr-4 font-medium">Sample</th>
                <th scope="col" className="py-2 pr-4 font-medium">Value</th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">Copy</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.fontSizes.map((token) => (
                <tr key={token.path} className="border-t border-line">
                  <td className="py-2 pr-4 font-mono text-sm">{token.path}</td>
                  <td className="py-2 pr-4" style={{ fontSize: token.value }}>
                    The quick brown fox
                  </td>
                  <td className="py-2 pr-4 font-mono text-sm text-ink-muted">
                    {token.value}
                  </td>
                  <td className="py-2">
                    <CopyButton value={token.value} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>
    </div>
  );
}
