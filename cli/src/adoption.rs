//! Adoption analytics: how much of the design system the source
//! tree actually uses.
//!
//! This module is a faithful Rust port of the TypeScript logic in
//! `src/lib/analytics.ts`, so the CLI and the `/analytics` dashboard
//! agree by construction. The rules, in full:
//!
//! * **Token adoption** is measured over the 27 semantic colour
//!   tokens. A token counts as used when some hand-written source
//!   file references it — either as its CSS variable
//!   (`--color-surface-default`) or as a Tailwind utility built from
//!   its stem (`bg-surface`, `text-ink`, `border-line`, `bg-brand`,
//!   ...).
//! * The **utility stem** drops the `color` root and a trailing
//!   `default`, then aliases the root segment: `surface` stays
//!   `surface`, `text` becomes `ink`, `border` becomes `line`,
//!   `interactive` becomes `brand`; `success`, `warning`, `danger`
//!   and `info` keep their names. So `color.text.muted` maps to
//!   `ink-muted` and `color.interactive.on` maps to `brand-on`.
//! * A utility match requires a non-word character (or start of file)
//!   before the utility prefix — so `hover:bg-brand` matches — and
//!   rejects a longer stem after it, so `bg-surface` does not match
//!   `bg-surface-muted`. This is the same boundary logic as the
//!   TypeScript regular expression, implemented here by direct
//!   scanning because the standard library has no regex engine.
//! * The **`@theme` mapping block is excluded**: `globals.css`
//!   declares the token-to-utility mapping there, listing every
//!   token by construction, and counting it would make adoption
//!   trivially 100%.
//! * Only hand-written sources count: `.tsx` / `.ts` / `.css` files
//!   under `src/`, excluding stories, tests, `__tests__` directories,
//!   and the generated `tokens.css`.
//! * **Component usage** counts JSX usages (`<Button`, `<Table`,
//!   ...) across the same file map. Toast has no JSX tag of its own
//!   — it is used via `<ToastProvider>` and the `useToast()` hook,
//!   so both are counted.
//! * **Theme coverage** counts each theme's overrides against the
//!   27 semantic tokens.
//!
//! The headline figure for the repository is 85% — 23 of 27 semantic
//! tokens used. The four unused tokens are `success.on`,
//! `warning.on`, `info.on`, and `text.inverse`: tone `on` tokens with
//! no filled-button form, and an inverse text token whose only
//! renderings are the primary fill and its hover state.

use crate::tokens::{path_to_css_variable, Token};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

/// The ten library components tracked for usage counts.
pub const TRACKED_COMPONENTS: [&str; 10] = [
    "Button", "Badge", "Card", "Input", "Select", "Table", "Modal", "Toast", "Tabs",
    "Progress",
];

/// Root-segment alias: semantic group to Tailwind utility stem.
/// Mirrors `ROOT_ALIAS` in `src/lib/analytics.ts`.
pub fn root_alias(root: &str) -> &str {
    match root {
        "surface" => "surface",
        "text" => "ink",
        "border" => "line",
        "interactive" => "brand",
        "success" => "success",
        "warning" => "warning",
        "danger" => "danger",
        "info" => "info",
        other => other,
    }
}

/// Derive the Tailwind utility stem for a semantic colour token.
///
/// `color.surface.default` -> `"surface"`,
/// `color.text.muted` -> `"ink-muted"`,
/// `color.interactive.on` -> `"brand-on"`,
/// `color.success.text` -> `"success-text"`.
pub fn token_utility_stem(path: &str) -> String {
    let segments: Vec<&str> = path.split('.').collect();
    if segments.len() < 2 {
        return String::new();
    }
    let mut meaningful: Vec<&str> = segments[1..].to_vec();
    if meaningful.last() == Some(&"default") {
        meaningful.pop();
    }
    if meaningful.is_empty() {
        return String::new();
    }
    let aliased = root_alias(meaningful[0]);
    let mut parts = vec![aliased];
    parts.extend_from_slice(&meaningful[1..]);
    parts.join("-")
}

/// Tailwind utility prefixes a token stem may appear under.
/// Mirrors `UTILITY_PREFIXES` in `src/lib/analytics.ts`.
pub const UTILITY_PREFIXES: [&str; 15] = [
    "bg",
    "text",
    "border",
    "ring",
    "outline",
    "divide",
    "decoration",
    "accent",
    "caret",
    "fill",
    "stroke",
    "from",
    "via",
    "to",
    "shadow",
];

/// True when a byte may be part of a class-name word: a letter, a
/// digit, an underscore, or a hyphen. The utility match requires a
/// character outside this set (or the start of the file) before the
/// prefix, and rejects one after the stem.
fn is_word_char(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-'
}

/// True when the combined source text references the token, either as
/// its CSS variable or as a Tailwind utility built from its stem.
///
/// The utility match is the direct equivalent of the TypeScript
/// regular expression
/// `(?:^|[^A-Za-z0-9_-])(?:bg|text|...)-<stem>(?![A-Za-z0-9_-])`:
/// the prefix must start at the beginning of the text or after a
/// non-word character, and the character after the stem must not be
/// a word character.
pub fn is_token_used(path: &str, source: &str) -> bool {
    if source.contains(&path_to_css_variable(path)) {
        return true;
    }
    let stem = token_utility_stem(path);
    if stem.is_empty() {
        return false;
    }
    let bytes = source.as_bytes();
    for prefix in UTILITY_PREFIXES {
        let needle = format!("{prefix}-{stem}");
        let needle_bytes = needle.as_bytes();
        let mut start = 0;
        while let Some(found) = find_subslice(&bytes[start..], needle_bytes) {
            let index = start + found;
            let before_ok = index == 0 || !is_word_char(bytes[index - 1]);
            let after_index = index + needle_bytes.len();
            let after_ok = after_index >= bytes.len() || !is_word_char(bytes[after_index]);
            if before_ok && after_ok {
                return true;
            }
            start = index + 1;
        }
    }
    false
}

/// Find the first occurrence of `needle` in `haystack`, as a byte
/// offset, or `None`.
fn find_subslice(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    haystack
        .windows(needle.len())
        .position(|window| window == needle)
}

/// Remove `@theme { ... }` blocks from a CSS file.
///
/// The `@theme` block in `globals.css` declares the token-to-utility
/// mapping — it references every semantic token by construction, so
/// counting it as usage would make adoption trivially 100%. Brace
/// depth is tracked so nested rules inside the block are removed
/// with it. Unbalanced input is left as-is past the point where the
/// scan gives up, rather than deleting the rest of the file.
pub fn strip_theme_blocks(css: &str) -> String {
    let mut out = css.to_string();
    while let Some(at) = out.find("@theme") {
        let open = match out[at..].find('{') {
            Some(offset) => at + offset,
            None => break,
        };
        let bytes = out.as_bytes();
        let mut depth = 0usize;
        let mut close: Option<usize> = None;
        let mut i = open;
        while i < bytes.len() {
            match bytes[i] {
                b'{' => depth += 1,
                b'}' => {
                    depth -= 1;
                    if depth == 0 {
                        close = Some(i);
                        break;
                    }
                }
                _ => {}
            }
            i += 1;
        }
        let close = match close {
            Some(close) => close,
            None => break,
        };
        out.replace_range(at..=close, "");
    }
    out
}

/// One token's adoption row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TokenAdoptionRow {
    /// Dotted token path, for example `color.surface.default`.
    pub path: String,
    /// Whether any scanned source references the token.
    pub used: bool,
}

/// Token adoption over the semantic colour tokens.
#[derive(Debug, Clone)]
pub struct TokenAdoption {
    /// One row per semantic token, in token-file order.
    pub rows: Vec<TokenAdoptionRow>,
    /// Tokens referenced by at least one source file.
    pub used_count: usize,
    /// Tokens measured (27 for the real repository).
    pub total: usize,
    /// Whole-number percent, rounded like the TypeScript version.
    pub percent: usize,
}

/// Compute token adoption from semantic tokens and a map of
/// repo-relative file path to (already `@theme`-stripped) contents.
pub fn compute_token_adoption(
    semantic_tokens: &[Token],
    files: &BTreeMap<String, String>,
) -> TokenAdoption {
    let combined = files.values().cloned().collect::<Vec<String>>().join("\n");
    let rows: Vec<TokenAdoptionRow> = semantic_tokens
        .iter()
        .map(|token| TokenAdoptionRow {
            path: token.path.clone(),
            used: is_token_used(&token.path, &combined),
        })
        .collect();
    let used_count = rows.iter().filter(|row| row.used).count();
    let total = rows.len();
    TokenAdoption {
        rows,
        used_count,
        total,
        percent: percent_of(used_count, total),
    }
}

/// Whole-number percent, rounded half away from zero the way the
/// TypeScript `Math.round` does it. Zero total is 0%.
pub fn percent_of(part: usize, total: usize) -> usize {
    if total == 0 {
        0
    } else {
        ((part as f64 / total as f64) * 100.0).round() as usize
    }
}

/// One component's usage row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ComponentUsageRow {
    /// Component name, for example `Button`.
    pub name: String,
    /// JSX usages counted across the scanned sources.
    pub count: usize,
}

/// Count JSX usages of one component name in the combined source.
///
/// Toast has no JSX tag of its own — it is used via `<ToastProvider>`
/// and the `useToast()` hook, so both are counted. Every other
/// component is counted by its opening JSX tag.
pub fn count_component_usage(name: &str, source: &str) -> usize {
    if name == "Toast" {
        return count_jsx_tag(source, "ToastProvider") + count_substring(source, "useToast(");
    }
    count_jsx_tag(source, name)
}

/// Count occurrences of an opening JSX tag `<Name` followed by
/// whitespace, `/`, or `>`.
pub fn count_jsx_tag(source: &str, name: &str) -> usize {
    let bytes = source.as_bytes();
    let needle = format!("<{name}");
    let needle_bytes = needle.as_bytes();
    let mut count = 0;
    let mut start = 0;
    while let Some(found) = find_subslice(&bytes[start..], needle_bytes) {
        let index = start + found;
        let after = index + needle_bytes.len();
        let follows = after >= bytes.len()
            || matches!(bytes[after], b' ' | b'\t' | b'\n' | b'\r' | b'/' | b'>');
        if follows {
            count += 1;
        }
        start = index + 1;
    }
    count
}

/// Count plain substring occurrences.
pub fn count_substring(source: &str, needle: &str) -> usize {
    if needle.is_empty() {
        return 0;
    }
    let bytes = source.as_bytes();
    let needle_bytes = needle.as_bytes();
    let mut count = 0;
    let mut start = 0;
    while let Some(found) = find_subslice(&bytes[start..], needle_bytes) {
        count += 1;
        start = start + found + 1;
    }
    count
}

/// Compute component usage for the tracked components.
pub fn compute_component_usage(
    files: &BTreeMap<String, String>,
    names: &[&str],
) -> Vec<ComponentUsageRow> {
    let combined = files.values().cloned().collect::<Vec<String>>().join("\n");
    names
        .iter()
        .map(|name| ComponentUsageRow {
            name: name.to_string(),
            count: count_component_usage(name, &combined),
        })
        .collect()
}

/// One theme's coverage row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ThemeCoverageRow {
    /// Theme id, for example `sunset`.
    pub id: String,
    /// Display name.
    pub name: String,
    /// Overrides the theme carries.
    pub overrides: usize,
    /// Semantic tokens measured against (27 for the real repository).
    pub total: usize,
    /// Whole-number percent.
    pub percent: usize,
}

/// Compute theme coverage from override counts.
pub fn compute_theme_coverage(
    semantic_total: usize,
    themes: &[(String, String, usize)],
) -> Vec<ThemeCoverageRow> {
    themes
        .iter()
        .map(|(id, name, overrides)| ThemeCoverageRow {
            id: id.clone(),
            name: name.clone(),
            overrides: *overrides,
            total: semantic_total,
            percent: percent_of(*overrides, semantic_total),
        })
        .collect()
}

/// Read the real source tree into a file map, mirroring
/// `loadSourceFiles` in `src/lib/analytics.ts`.
///
/// Only hand-written sources count: `.tsx` / `.ts` / `.css` under
/// `src/`, excluding stories, tests, `__tests__` directories, and the
/// generated `tokens.css`. CSS files have their `@theme` blocks
/// stripped before they are stored. Keys are repo-relative paths
/// (`src/...`) for stable output.
pub fn load_source_files(src_dir: &Path, repo_root: &Path) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    load_source_files_into(src_dir, repo_root, &mut out);
    out
}

fn load_source_files_into(dir: &Path, repo_root: &Path, out: &mut BTreeMap<String, String>) {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    let mut paths: Vec<PathBuf> = entries.filter_map(|entry| entry.ok().map(|e| e.path())).collect();
    paths.sort();
    for full in paths {
        let file_name = full
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("")
            .to_string();
        let metadata = match fs::metadata(&full) {
            Ok(metadata) => metadata,
            Err(_) => continue,
        };
        if metadata.is_dir() {
            if file_name == "__tests__" {
                continue;
            }
            load_source_files_into(&full, repo_root, out);
            continue;
        }
        if !is_source_extension(&file_name) {
            continue;
        }
        if file_name.ends_with(".stories.tsx") {
            continue;
        }
        if file_name.ends_with(".test.tsx") || file_name.ends_with(".test.ts") {
            continue;
        }
        if file_name == "tokens.css" {
            continue;
        }
        let content = match fs::read_to_string(&full) {
            Ok(content) => content,
            Err(_) => continue,
        };
        let relative = full
            .strip_prefix(repo_root)
            .unwrap_or(&full)
            .to_string_lossy()
            .replace('\\', "/");
        let stored = if file_name.ends_with(".css") {
            strip_theme_blocks(&content)
        } else {
            content
        };
        out.insert(relative, stored);
    }
}

fn is_source_extension(file_name: &str) -> bool {
    file_name.ends_with(".tsx") || file_name.ends_with(".ts") || file_name.ends_with(".css")
}

/// CSV of exactly the rows the analytics page summarises: one line
/// per token adoption row and one per component usage row.
pub fn build_analytics_csv(
    adoption: &TokenAdoption,
    component_usage: &[ComponentUsageRow],
) -> String {
    let mut lines = vec!["section,token_or_component,used_or_count".to_string()];
    for row in &adoption.rows {
        lines.push(format!(
            "token adoption,{},{ }",
            row.path,
            if row.used { "used" } else { "unused" }
        ));
    }
    for row in component_usage {
        lines.push(format!("component usage,{},{}", row.name, row.count));
    }
    lines.push(String::new());
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tokens::Token;

    fn semantic_token(path: &str) -> Token {
        Token {
            path: path.to_string(),
            token_type: "color".to_string(),
            value: "#ffffff".to_string(),
            source: "semantic.json".to_string(),
        }
    }

    #[test]
    fn utility_stems_match_the_typescript_version() {
        assert_eq!(token_utility_stem("color.surface.default"), "surface");
        assert_eq!(token_utility_stem("color.surface.muted"), "surface-muted");
        assert_eq!(token_utility_stem("color.surface.raised"), "surface-raised");
        assert_eq!(token_utility_stem("color.text.default"), "ink");
        assert_eq!(token_utility_stem("color.text.muted"), "ink-muted");
        assert_eq!(token_utility_stem("color.text.inverse"), "ink-inverse");
        assert_eq!(token_utility_stem("color.border.default"), "line");
        assert_eq!(token_utility_stem("color.border.strong"), "line-strong");
        assert_eq!(token_utility_stem("color.interactive.default"), "brand");
        assert_eq!(token_utility_stem("color.interactive.hover"), "brand-hover");
        assert_eq!(token_utility_stem("color.interactive.on"), "brand-on");
        assert_eq!(token_utility_stem("color.success.default"), "success");
        assert_eq!(token_utility_stem("color.success.text"), "success-text");
        assert_eq!(token_utility_stem("color.success.on"), "success-on");
        assert_eq!(token_utility_stem("color.warning.muted"), "warning-muted");
        assert_eq!(token_utility_stem("color.danger.text"), "danger-text");
        assert_eq!(token_utility_stem("color.info.on"), "info-on");
    }

    #[test]
    fn utility_stem_handles_degenerate_paths() {
        assert_eq!(token_utility_stem("color"), "");
        assert_eq!(token_utility_stem("color.default"), "");
        assert_eq!(token_utility_stem(""), "");
    }

    #[test]
    fn css_variable_match_counts_as_used() {
        assert!(is_token_used(
            "color.surface.default",
            ".card { background: var(--color-surface-default); }"
        ));
    }

    #[test]
    fn utility_match_counts_as_used() {
        assert!(is_token_used("color.surface.default", r#"<div className="bg-surface">"#));
        assert!(is_token_used(
            "color.text.muted",
            r#"<p className="text-ink-muted">"#,
        ));
        assert!(is_token_used(
            "color.interactive.default",
            r#"<button className="hover:bg-brand">"#
        ));
        assert!(is_token_used(
            "color.border.default",
            r#"<div className="border-line">"#
        ));
        assert!(is_token_used(
            "color.success.text",
            r#"<span className="text-success-text">"#
        ));
    }

    #[test]
    fn utility_match_rejects_longer_stems() {
        // bg-surface must not match bg-surface-muted.
        assert!(!is_token_used(
            "color.surface.default",
            r#"<div className="bg-surface-muted">"#
        ));
        // text-ink must not match text-ink-muted.
        assert!(!is_token_used(
            "color.text.default",
            r#"<p className="text-ink-muted">"#
        ));
    }

    #[test]
    fn utility_match_rejects_word_char_prefix() {
        // "xbg-surface" is one longer class name, not the utility.
        assert!(!is_token_used("color.surface.default", "xbg-surface"));
        // A hyphen before the prefix is still a word character.
        assert!(!is_token_used("color.surface.default", "my-bg-surface"));
    }

    #[test]
    fn utility_match_accepts_many_prefixes() {
        assert!(is_token_used(
            "color.surface.default",
            "ring-surface shadow-surface from-surface"
        ));
        assert!(is_token_used("color.text.muted", "decoration-ink-muted"));
    }

    #[test]
    fn unused_token_is_not_found() {
        assert!(!is_token_used(
            "color.success.on",
            r#"<div className="bg-surface text-ink">"#,
        ));
    }

    #[test]
    fn strip_theme_blocks_removes_the_mapping() {
        let css = "@theme {\n  --color-surface: var(--color-surface-default);\n}\n.base {\n  color: var(--color-text-default);\n}\n";
        let stripped = strip_theme_blocks(css);
        assert!(!stripped.contains("@theme"));
        assert!(!stripped.contains("--color-surface:"));
        assert!(stripped.contains("var(--color-text-default)"));
    }

    #[test]
    fn strip_theme_blocks_handles_nested_braces() {
        let css = "@theme {\n  --a: 1;\n  @media (min-width: 640px) {\n    --b: 2;\n  }\n}\n.keep { color: red; }\n";
        let stripped = strip_theme_blocks(css);
        assert!(!stripped.contains("--a:"));
        assert!(!stripped.contains("--b:"));
        assert!(stripped.contains(".keep"));
    }

    #[test]
    fn strip_theme_blocks_removes_every_block() {
        let css = "@theme { --a: 1; }\n.middle { color: red; }\n@theme { --b: 2; }\n";
        let stripped = strip_theme_blocks(css);
        assert!(!stripped.contains("@theme"));
        assert!(stripped.contains(".middle"));
    }

    #[test]
    fn strip_theme_blocks_leaves_plain_css_alone() {
        let css = ".card { background: var(--color-surface-default); }\n";
        assert_eq!(strip_theme_blocks(css), css);
    }

    #[test]
    fn strip_theme_blocks_tolerates_unbalanced_input() {
        let css = "@theme { --a: 1;\n.keep { color: red; }\n";
        let stripped = strip_theme_blocks(css);
        // No closing brace: the scan gives up and keeps the input.
        assert!(stripped.contains(".keep"));
    }

    #[test]
    fn adoption_counts_used_and_unused() {
        let tokens = vec![
            semantic_token("color.surface.default"),
            semantic_token("color.success.on"),
            semantic_token("color.text.muted"),
        ];
        let mut files = BTreeMap::new();
        files.insert(
            "src/components/Card.tsx".to_string(),
            "<div className=\"bg-surface text-ink-muted\">".to_string(),
        );
        let adoption = compute_token_adoption(&tokens, &files);
        assert_eq!(adoption.total, 3);
        assert_eq!(adoption.used_count, 2);
        assert_eq!(adoption.percent, 67);
        assert!(adoption.rows[0].used);
        assert!(!adoption.rows[1].used);
        assert!(adoption.rows[2].used);
    }

    #[test]
    fn adoption_percent_rounds_like_math_round() {
        assert_eq!(percent_of(23, 27), 85);
        assert_eq!(percent_of(1, 3), 33);
        assert_eq!(percent_of(2, 3), 67);
        assert_eq!(percent_of(0, 0), 0);
        assert_eq!(percent_of(19, 27), 70);
        assert_eq!(percent_of(14, 27), 52);
        assert_eq!(percent_of(11, 27), 41);
    }

    #[test]
    fn component_usage_counts_jsx_tags() {
        let source = "<Button>one</Button>\n<Button />\n<Buttonex />\n<Buttonx>";
        assert_eq!(count_component_usage("Button", source), 2);
        assert_eq!(count_component_usage("Card", source), 0);
    }

    #[test]
    fn toast_counts_provider_and_hook() {
        let source = "<ToastProvider><App /></ToastProvider>\nconst { toast } = useToast();\nuseToast();";
        assert_eq!(count_component_usage("Toast", source), 3);
    }

    #[test]
    fn component_usage_rows_cover_all_tracked() {
        let mut files = BTreeMap::new();
        files.insert(
            "src/app/page.tsx".to_string(),
            "<Button /><Button /><Badge />".to_string(),
        );
        let rows = compute_component_usage(&files, &TRACKED_COMPONENTS);
        assert_eq!(rows.len(), 10);
        assert_eq!(rows[0].name, "Button");
        assert_eq!(rows[0].count, 2);
        assert_eq!(rows[1].count, 1);
        assert_eq!(rows.iter().map(|row| row.count).sum::<usize>(), 3);
    }

    #[test]
    fn theme_coverage_percentages() {
        let rows = compute_theme_coverage(
            27,
            &[
                ("dark".to_string(), "Dark".to_string(), 19),
                ("ocean".to_string(), "Ocean".to_string(), 14),
                ("sunset".to_string(), "Sunset".to_string(), 11),
            ],
        );
        assert_eq!(rows[0].percent, 70);
        assert_eq!(rows[1].percent, 52);
        assert_eq!(rows[2].percent, 41);
    }

    #[test]
    fn analytics_csv_matches_the_typescript_shape() {
        let tokens = vec![semantic_token("color.surface.default")];
        let mut files = BTreeMap::new();
        files.insert(
            "src/app/page.tsx".to_string(),
            "<div className=\"bg-surface\">".to_string(),
        );
        let adoption = compute_token_adoption(&tokens, &files);
        let usage = compute_component_usage(&files, &["Button"]);
        let csv = build_analytics_csv(&adoption, &usage);
        assert!(csv.starts_with("section,token_or_component,used_or_count\n"));
        assert!(csv.contains("token adoption,color.surface.default,used\n"));
        assert!(csv.contains("component usage,Button,0\n"));
    }

    #[test]
    fn source_loader_excludes_stories_tests_and_generated_css() {
        let dir = std::env::temp_dir().join("prism-tokens-adoption-test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("src/app")).unwrap();
        fs::create_dir_all(dir.join("src/lib/__tests__")).unwrap();
        fs::write(dir.join("src/app/page.tsx"), "<Button />").unwrap();
        fs::write(dir.join("src/app/page.stories.tsx"), "<Button />").unwrap();
        fs::write(dir.join("src/app/page.test.tsx"), "<Button />").unwrap();
        fs::write(dir.join("src/lib/__tests__/x.test.ts"), "<Button />").unwrap();
        fs::write(dir.join("src/app/tokens.css"), "--color-surface: red;").unwrap();
        fs::write(
            dir.join("src/app/globals.css"),
            "@theme { --color-surface: red; }\n.base { color: var(--color-text-default); }",
        )
        .unwrap();
        fs::write(dir.join("src/notes.md"), "<Button />").unwrap();

        let files = load_source_files(&dir.join("src"), &dir);
        assert_eq!(files.len(), 2);
        assert!(files.contains_key("src/app/page.tsx"));
        assert!(files.contains_key("src/app/globals.css"));
        assert!(files["src/app/globals.css"].contains("var(--color-text-default)"));
        assert!(!files["src/app/globals.css"].contains("@theme"));
        let _ = fs::remove_dir_all(&dir);
    }
}
