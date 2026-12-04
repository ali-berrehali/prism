"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  MARKETPLACE_EVENT,
  MARKETPLACE_STORAGE_KEY,
  MARKETPLACE_STYLE_ID,
  parseStoredTheme,
  resolveThemeVariables,
  themeVariablesCss,
} from "@/lib/marketplace";
import { validateTheme } from "@/lib/theme-validator";
import { tokenRows, type TokenNode } from "@/lib/tokens";
import type { TokenEntry } from "@/lib/tokens";

export type MarketplaceThemeView = {
  id: string;
  name: string;
  author: string;
  description: string;
  overrides: TokenEntry[];
  variables: Record<string, string>;
};

type UploadedTheme = {
  name: string;
  variables: Record<string, string>;
  overrideCount: number;
};

const SWATCH_VARS = [
  "--color-surface-default",
  "--color-surface-raised",
  "--color-interactive-default",
  "--color-text-default",
  "--color-success-default",
  "--color-warning-default",
  "--color-danger-default",
  "--color-info-default",
] as const;

/** Install (or replace) the marketplace <style> element. */
function installStyle(variables: Record<string, string>): void {
  let style = document.getElementById(MARKETPLACE_STYLE_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = MARKETPLACE_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = themeVariablesCss(variables);
}

function removeStyle(): void {
  document.getElementById(MARKETPLACE_STYLE_ID)?.remove();
}

/**
 * Marketplace client — preview, apply, remove, and upload. Preview
 * only installs the <style> element for this session; Apply also
 * writes the theme to localStorage, so the no-flash init script can
 * restore it before first paint. Nothing is persisted without an
 * explicit Apply click, and theme JSON values are only ever colour
 * strings — never executed.
 */
export function MarketplaceClient({
  themes,
  semanticPaths,
  referencePaths,
  primitives,
  semantic,
}: {
  themes: MarketplaceThemeView[];
  semanticPaths: string[];
  referencePaths: string[];
  primitives: TokenEntry[];
  semantic: TokenEntry[];
}) {
  // Lazy initial state reads the persisted theme once; the effect
  // below only subscribes to later changes (no setState in effect).
  const [appliedId, setAppliedId] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : (parseStoredTheme(localStorage.getItem(MARKETPLACE_STORAGE_KEY))?.id ??
        null),
  );
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [uploadText, setUploadText] = useState("");
  const [uploadName, setUploadName] = useState("");
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [uploaded, setUploaded] = useState<UploadedTheme | null>(null);
  const [message, setMessage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshApplied = useCallback(() => {
    setAppliedId(
      parseStoredTheme(localStorage.getItem(MARKETPLACE_STORAGE_KEY))?.id ??
        null,
    );
  }, []);

  useEffect(() => {
    window.addEventListener("ds-theme-change", refreshApplied);
    window.addEventListener(MARKETPLACE_EVENT, refreshApplied);
    return () => {
      window.removeEventListener("ds-theme-change", refreshApplied);
      window.removeEventListener(MARKETPLACE_EVENT, refreshApplied);
    };
  }, [refreshApplied]);

  function applyTheme(
    id: string,
    name: string,
    variables: Record<string, string>,
  ): void {
    // Marketplace themes build on the light theme: the base
    // attribute is set to light, then the overrides layer on top.
    document.documentElement.setAttribute("data-theme", "light");
    try {
      localStorage.setItem("ds-theme", "light");
      localStorage.setItem(
        MARKETPLACE_STORAGE_KEY,
        JSON.stringify({ id, name, variables }),
      );
    } catch {
      // Private mode: the theme still applies for this session.
    }
    installStyle(variables);
    setAppliedId(id);
    setPreviewId(null);
    setMessage(`${name} applied. It will survive reload.`);
    window.dispatchEvent(new Event(MARKETPLACE_EVENT));
    window.dispatchEvent(new Event("ds-theme-change"));
  }

  function previewTheme(
    id: string,
    name: string,
    variables: Record<string, string>,
  ): void {
    document.documentElement.setAttribute("data-theme", "light");
    installStyle(variables);
    setPreviewId(id);
    setMessage(`Previewing ${name}. Preview is not saved — Apply to keep it.`);
  }

  function removeTheme(): void {
    removeStyle();
    try {
      localStorage.removeItem(MARKETPLACE_STORAGE_KEY);
    } catch {
      // Nothing to remove.
    }
    setAppliedId(null);
    setPreviewId(null);
    setUploaded(null);
    setMessage("Marketplace theme removed. The light theme is active.");
    window.dispatchEvent(new Event(MARKETPLACE_EVENT));
  }

  function stopPreview(): void {
    const stored = parseStoredTheme(
      localStorage.getItem(MARKETPLACE_STORAGE_KEY),
    );
    if (stored) {
      installStyle(stored.variables);
    } else {
      removeStyle();
    }
    setPreviewId(null);
    setMessage("Preview stopped.");
  }

  function validateUpload(): void {
    setUploadErrors([]);
    setUploaded(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(uploadText) as unknown;
    } catch {
      setUploadErrors(["Not valid JSON: check the pasted text and try again."]);
      return;
    }
    const result = validateTheme(parsed, semanticPaths, referencePaths);
    if (!result.valid) {
      setUploadErrors(result.errors);
      return;
    }
    const overrides = tokenRows(parsed as TokenNode);
    const name =
      uploadName.trim() ||
      (parsed as { $description?: string }).$description?.slice(0, 40) ||
      "Uploaded theme";
    const variables = resolveThemeVariables(overrides, primitives, semantic);
    setUploaded({ name, variables, overrideCount: overrides.length });
    setMessage("Theme is valid. Preview it, then Apply to keep it.");
  }

  function onFileChosen(file: File | undefined): void {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setUploadText(String(reader.result ?? ""));
      setUploadName(file.name.replace(/\.json$/i, ""));
    };
    reader.readAsText(file);
  }

  return (
    <div className="flex flex-col gap-10">
      {message && (
        <p role="status" className="text-sm text-ink-muted">
          {message}
          {previewId && (
            <>
              {" "}
              <Button variant="ghost" size="sm" onClick={stopPreview}>
                Stop preview
              </Button>
            </>
          )}
          {appliedId && (
            <>
              {" "}
              <Button variant="ghost" size="sm" onClick={removeTheme}>
                Remove applied theme
              </Button>
            </>
          )}
        </p>
      )}

      <section aria-labelledby="built-in-heading" className="flex flex-col gap-4">
        <h2 id="built-in-heading" className="text-xl font-semibold">
          Built-in community themes
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {themes.map((theme) => (
            <Card key={theme.id}>
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-semibold">{theme.name}</h3>
                    <p className="text-sm text-ink-muted">
                      by {theme.author} · {theme.overrides.length} token overrides
                    </p>
                  </div>
                  {appliedId === theme.id && <Badge tone="success">Applied</Badge>}
                  {previewId === theme.id && appliedId !== theme.id && (
                    <Badge tone="info">Previewing</Badge>
                  )}
                </div>
                <div
                  className="flex gap-1"
                  role="img"
                  aria-label={`${theme.name} theme colours`}
                >
                  {SWATCH_VARS.map((variable) => (
                    <span
                      key={variable}
                      aria-hidden="true"
                      className="h-8 flex-1 rounded-sm border border-line"
                      style={{
                        backgroundColor:
                          theme.variables[variable] ?? "transparent",
                      }}
                    />
                  ))}
                </div>
                <p className="text-sm text-ink-muted">{theme.description}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    onClick={() =>
                      previewTheme(theme.id, theme.name, theme.variables)
                    }
                  >
                    Preview
                  </Button>
                  <Button
                    onClick={() =>
                      applyTheme(theme.id, theme.name, theme.variables)
                    }
                  >
                    Apply
                  </Button>
                  <a
                    href={`/api/export/theme/${theme.id}`}
                    download={`${theme.id}.json`}
                    className="inline-flex h-10 items-center rounded-md border border-line bg-surface-raised px-4 font-medium text-ink hover:bg-surface-muted"
                  >
                    Download JSON
                  </a>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {uploaded && (
        <section aria-labelledby="uploaded-heading" className="flex flex-col gap-4">
          <h2 id="uploaded-heading" className="text-xl font-semibold">
            Uploaded theme: {uploaded.name}
          </h2>
          <Card>
            <div className="flex flex-col gap-3">
              <p className="text-sm text-ink-muted">
                Valid theme with {uploaded.overrideCount} token overrides.
                It is not saved anywhere yet.
              </p>
              <div
                className="flex gap-1"
                role="img"
                aria-label={`${uploaded.name} theme colours`}
              >
                {SWATCH_VARS.map((variable) => (
                  <span
                    key={variable}
                    aria-hidden="true"
                    className="h-8 flex-1 rounded-sm border border-line"
                    style={{
                      backgroundColor:
                        uploaded.variables[variable] ?? "transparent",
                    }}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() =>
                    previewTheme("custom", uploaded.name, uploaded.variables)
                  }
                >
                  Preview
                </Button>
                <Button
                  onClick={() =>
                    applyTheme("custom", uploaded.name, uploaded.variables)
                  }
                >
                  Apply
                </Button>
              </div>
            </div>
          </Card>
        </section>
      )}

      <section aria-labelledby="upload-heading" className="flex flex-col gap-4">
        <h2 id="upload-heading" className="text-xl font-semibold">
          Upload your own theme
        </h2>
        <Card>
          <div className="flex flex-col gap-4">
            <p className="text-sm text-ink-muted">
              Paste a theme JSON file, or choose one from disk. It must
              use the same shape as the built-in themes: semantic token
              paths with hex colours or {"{references}"}. It is validated
              before it can be previewed or applied, and its values are
              never executed as code.
            </p>
            <Input
              label="Theme name (optional)"
              value={uploadName}
              onChange={(event) => setUploadName(event.target.value)}
              placeholder="My theme"
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="theme-json" className="text-sm font-medium text-ink">
                Theme JSON
              </label>
              <textarea
                id="theme-json"
                value={uploadText}
                onChange={(event) => setUploadText(event.target.value)}
                rows={8}
                placeholder='{"color": {"surface": {"default": {"$type": "color", "$value": "{color.sky.100}"}}}}'
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 font-mono text-sm text-ink focus:outline-2 focus:outline-brand"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="theme-file" className="text-sm font-medium text-ink">
                Or choose a JSON file
              </label>
              <input
                id="theme-file"
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                onChange={(event) => onFileChosen(event.target.files?.[0])}
                className="text-sm text-ink"
              />
            </div>
            {uploadErrors.length > 0 && (
              <div role="alert" className="rounded-md border border-danger bg-danger-muted p-3">
                <p className="text-sm font-medium text-danger-text">
                  This theme is not valid:
                </p>
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-sm text-danger-text">
                  {uploadErrors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <Button onClick={validateUpload}>Validate theme</Button>
            </div>
          </div>
        </Card>
      </section>
    </div>
  );
}
