//! DTCG token sources: parsing, flattening, and theme merging.
//!
//! A DTCG token file is a nested JSON object. Group keys build up a
//! dotted path (`color.surface.default`); a leaf is an object carrying
//! a `$type` and a `$value`. Keys starting with `$` other than those
//! two (for example `$description`) are file metadata and are skipped.
//!
//! A `$value` is one of:
//!
//! * a hex colour string such as `"#f1f5f9"` (`$type: "color"`),
//! * a dimension string such as `"24px"` (`$type: "dimension"`),
//! * a font stack, a weight, or a number, as a string or a JSON number,
//! * a reference to another token, written `"{color.neutral.200}"`.
//!
//! The module knows the Prism repository layout:
//!
//! ```text
//! tokens/
//!   primitives/color.json       47 colour primitives
//!   primitives/dimension.json   35 spacing / radius / type primitives
//!   semantic/color.json         27 semantic colour tokens (light theme)
//!   semantic/color.dark.json    19 dark-theme overrides
//!   themes/sunset.json          11 overrides
//!   themes/ocean.json           14 overrides
//!   themes/forest.json          14 overrides
//! ```
//!
//! A *view* is one theme's complete token set: the primitives plus the
//! semantic base plus that theme's overrides, with later layers winning
//! on path collisions. The light view has no overrides; the dark view
//! applies `semantic/color.dark.json`; every file in `tokens/themes/`
//! contributes its own view (named after the file stem).

use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

/// One flattened token: its dotted path, its declared `$type`, and its
/// raw `$value` exactly as written in the source file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Token {
    /// Dotted path, for example `color.surface.default`.
    pub path: String,
    /// Declared `$type`, for example `color` or `dimension`. The
    /// string `"unknown"` is used when a leaf carries no `$type`.
    pub token_type: String,
    /// Raw `$value`, as written: a hex string, a dimension string, a
    /// number rendered as text, or a `"{path}"` reference.
    pub value: String,
    /// The file this token was read from, repo-relative when known.
    pub source: String,
}

/// A parsed token file: its path on disk and its flattened tokens.
#[derive(Debug, Clone, Default)]
pub struct TokenFile {
    /// Path on disk, as passed to the loader.
    pub file: PathBuf,
    /// Flattened tokens in file order (depth-first, as written).
    pub tokens: Vec<Token>,
}

/// Every token source the validator knows about, loaded from a repo root.
#[derive(Debug, Default)]
pub struct TokenSources {
    /// `tokens/primitives/color.json`.
    pub primitive_colors: TokenFile,
    /// `tokens/primitives/dimension.json`.
    pub primitive_dimensions: TokenFile,
    /// `tokens/semantic/color.json` — the light-theme base.
    pub semantic_colors: TokenFile,
    /// `tokens/semantic/color.dark.json` — dark-theme overrides.
    pub semantic_dark: TokenFile,
    /// One entry per file in `tokens/themes/`, keyed by file stem.
    pub themes: BTreeMap<String, TokenFile>,
}

/// A single theme's complete token set: primitives, semantic base, and
/// that theme's overrides merged, later layers winning. The map key is
/// the dotted token path.
pub type TokenView = BTreeMap<String, Token>;

/// Extract every `{path}` reference embedded in a raw `$value`.
///
/// A value is usually exactly one reference (`"{color.neutral.200}"`),
/// but the scanner also finds references embedded in longer strings
/// (for example `"1px solid {color.border.default}"`). Malformed
/// braces with no closing `}` are ignored here — the type checker
/// reports a value that looks like a reference but is not well formed.
pub fn extract_references(value: &str) -> Vec<String> {
    let mut out = Vec::new();
    let bytes = value.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'{' {
            if let Some(close) = value[i + 1..].find('}') {
                let inner = &value[i + 1..i + 1 + close];
                if !inner.is_empty() && !inner.contains('{') && !inner.contains('}') {
                    out.push(inner.to_string());
                }
                i += close + 2;
                continue;
            }
            break;
        }
        i += 1;
    }
    out
}

/// True when the whole value is exactly one `{path}` reference.
pub fn is_reference(value: &str) -> bool {
    let refs = extract_references(value);
    refs.len() == 1 && value.trim() == format!("{{{}}}", refs[0])
}

/// True when the value contains at least one `{path}` reference.
pub fn has_reference(value: &str) -> bool {
    !extract_references(value).is_empty()
}

/// Flatten one DTCG JSON value into tokens.
///
/// Group keys extend the path; a leaf is any object carrying a
/// `$value` key. Keys starting with `$` (metadata such as
/// `$description`) never become path segments. A non-object value
/// directly under a group is not a token and is reported through the
/// returned `problems` list instead of being silently dropped.
pub fn flatten_value(value: &Value, source: &str) -> (Vec<Token>, Vec<String>) {
    let mut tokens = Vec::new();
    let mut problems = Vec::new();
    flatten_node(value, String::new(), source, &mut tokens, &mut problems);
    (tokens, problems)
}

fn flatten_node(
    node: &Value,
    prefix: String,
    source: &str,
    out: &mut Vec<Token>,
    problems: &mut Vec<String>,
) {
    let object = match node.as_object() {
        Some(object) => object,
        None => {
            problems.push(format!(
                "expected an object at path {path}",
                path = if prefix.is_empty() { "(root)" } else { &prefix }
            ));
            return;
        }
    };
    for (key, child) in object {
        if key.starts_with('$') {
            continue;
        }
        let path = if prefix.is_empty() {
            key.clone()
        } else {
            format!("{prefix}.{key}")
        };
        match child.as_object() {
            Some(child_object) if child_object.contains_key("$value") => {
                let token_type = child_object
                    .get("$type")
                    .and_then(|t| t.as_str())
                    .unwrap_or("unknown")
                    .to_string();
                let value = value_to_string(child_object.get("$value"));
                out.push(Token {
                    path,
                    token_type,
                    value,
                    source: source.to_string(),
                });
            }
            Some(_) => flatten_node(child, path, source, out, problems),
            None => {
                problems.push(format!(
                    "token node at {path} is not an object; DTCG leaves must be objects with $type and $value"
                ));
            }
        }
    }
}

/// Render a `$value` JSON value as the string the rest of the
/// validator works with. Strings pass through unchanged; numbers are
/// rendered without trailing formatting (an integer stays `700`, a
/// float stays `1.5`); anything else is serialised as compact JSON so
/// the type checker can reject it with a clear message.
fn value_to_string(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(text)) => text.clone(),
        Some(Value::Number(number)) => number.to_string(),
        Some(Value::Bool(flag)) => flag.to_string(),
        Some(Value::Null) | None => String::new(),
        Some(other) => other.to_string(),
    }
}

/// Parse one token file from disk. The returned problems cover
/// malformed structure found while flattening (non-object nodes);
/// JSON syntax errors are returned as `Err`.
pub fn load_token_file(path: &Path) -> Result<(TokenFile, Vec<String>), String> {
    let text = fs::read_to_string(path)
        .map_err(|err| format!("cannot read {}: {err}", path.display()))?;
    let parsed: Value = serde_json::from_str(&text)
        .map_err(|err| format!("cannot parse {} as JSON: {err}", path.display()))?;
    let source = path.display().to_string();
    let (tokens, problems) = flatten_value(&parsed, &source);
    Ok((TokenFile { file: path.to_path_buf(), tokens }, problems))
}

/// Load every token source under a repository root.
///
/// Missing optional files are tolerated: a theme file that does not
/// exist simply contributes no view, and a missing dark-override file
/// leaves the dark view equal to light. The two primitive files and
/// the semantic base are required — without them there is nothing to
/// validate — and a missing one is an error.
pub fn load_token_sources(root: &Path) -> Result<TokenSources, String> {
    let tokens_dir = root.join("tokens");
    let mut sources = TokenSources::default();

    let (file, problems) = load_token_file(&tokens_dir.join("primitives/color.json"))?;
    report_flatten_problems(&file, &problems);
    sources.primitive_colors = file;

    let (file, problems) = load_token_file(&tokens_dir.join("primitives/dimension.json"))?;
    report_flatten_problems(&file, &problems);
    sources.primitive_dimensions = file;

    let (file, problems) = load_token_file(&tokens_dir.join("semantic/color.json"))?;
    report_flatten_problems(&file, &problems);
    sources.semantic_colors = file;

    let dark_path = tokens_dir.join("semantic/color.dark.json");
    if dark_path.exists() {
        let (file, problems) = load_token_file(&dark_path)?;
        report_flatten_problems(&file, &problems);
        sources.semantic_dark = file;
    }

    let themes_dir = tokens_dir.join("themes");
    if themes_dir.is_dir() {
        let mut entries: Vec<PathBuf> = fs::read_dir(&themes_dir)
            .map_err(|err| format!("cannot list {}: {err}", themes_dir.display()))?
            .filter_map(|entry| entry.ok().map(|entry| entry.path()))
            .filter(|path| path.extension().and_then(|ext| ext.to_str()) == Some("json"))
            .collect();
        entries.sort();
        for path in entries {
            let stem = path
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or("theme")
                .to_string();
            let (file, problems) = load_token_file(&path)?;
            report_flatten_problems(&file, &problems);
            sources.themes.insert(stem, file);
        }
    }

    Ok(sources)
}

fn report_flatten_problems(file: &TokenFile, problems: &[String]) {
    for problem in problems {
        eprintln!("warning: {}: {problem}", file.file.display());
    }
}

/// Merge token files into one view, in order: later files override
/// earlier ones on path collisions. The map keeps the winning token,
/// so an override's source file is the one reported for that path.
pub fn merge_into_view(files: &[&TokenFile]) -> TokenView {
    let mut view = TokenView::new();
    for file in files {
        for token in &file.tokens {
            view.insert(token.path.clone(), token.clone());
        }
    }
    view
}

/// Build every theme view for a loaded set of sources.
///
/// The returned map is ordered light, dark, then each theme file in
/// alphabetical order. A view's tokens are the primitives plus the
/// semantic base plus that view's overrides.
pub fn build_views(sources: &TokenSources) -> BTreeMap<String, TokenView> {
    let mut views = BTreeMap::new();
    let base: Vec<&TokenFile> = vec![
        &sources.primitive_colors,
        &sources.primitive_dimensions,
        &sources.semantic_colors,
    ];
    views.insert("light".to_string(), merge_into_view(&base));
    let mut dark: Vec<&TokenFile> = base.clone();
    dark.push(&sources.semantic_dark);
    views.insert("dark".to_string(), merge_into_view(&dark));
    for (name, theme) in &sources.themes {
        let mut themed: Vec<&TokenFile> = base.clone();
        themed.push(theme);
        views.insert(name.clone(), merge_into_view(&themed));
    }
    views
}

/// The semantic colour tokens only: the 27 tokens of the light-theme
/// semantic base. These are the tokens adoption is measured against.
pub fn semantic_color_tokens(sources: &TokenSources) -> &[Token] {
    &sources.semantic_colors.tokens
}

/// Convert a dotted token path to its CSS variable name, without the
/// leading dashes: `color.surface.default` becomes
/// `color-surface-default`, matching `src/app/tokens.css`.
pub fn path_to_css_var(path: &str) -> String {
    path.replace('.', "-")
}

/// Convert a dotted token path to its full CSS variable, with the
/// leading dashes: `color.surface.default` becomes
/// `--color-surface-default`.
pub fn path_to_css_variable(path: &str) -> String {
    format!("--{}", path_to_css_var(path))
}

/// Override-entry counts per theme, matching how the `/analytics`
/// dashboard counts them (`DARK_OVERRIDES.length`,
/// `SUNSET_OVERRIDES.length`, ... in `src/lib/analytics-data.ts`):
/// the number of tokens the theme file itself lists, whether or not
/// an entry repeats the light value. Ocean and Forest each list 14
/// entries, three of which repeat the light value — so they report
/// 14/27 (52%), not 11/27.
pub fn theme_override_counts(sources: &TokenSources) -> Vec<(String, String, usize)> {
    let mut out = vec![(
        "dark".to_string(),
        "Dark".to_string(),
        sources.semantic_dark.tokens.len(),
    )];
    for (name, file) in &sources.themes {
        let mut chars = name.chars();
        let display = match chars.next() {
            Some(first) => first.to_ascii_uppercase().to_string() + chars.as_str(),
            None => String::new(),
        };
        out.push((name.clone(), display, file.tokens.len()));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn fixture_value() -> Value {
        json!({
            "$description": "Fixture tokens.",
            "color": {
                "neutral": {
                    "100": {"$type": "color", "$value": "#f1f5f9"},
                    "900": {"$type": "color", "$value": "#0f172a"}
                },
                "surface": {
                    "default": {"$type": "color", "$value": "{color.neutral.100}"}
                }
            },
            "spacing": {
                "1": {"$type": "dimension", "$value": "4px"}
            }
        })
    }

    #[test]
    fn flatten_skips_metadata_and_finds_leaves() {
        let (tokens, problems) = flatten_value(&fixture_value(), "fixture.json");
        assert!(problems.is_empty());
        assert_eq!(tokens.len(), 4);
        assert_eq!(tokens[0].path, "color.neutral.100");
        assert_eq!(tokens[0].token_type, "color");
        assert_eq!(tokens[0].value, "#f1f5f9");
        assert_eq!(tokens[2].path, "color.surface.default");
        assert_eq!(tokens[2].value, "{color.neutral.100}");
        assert_eq!(tokens[3].path, "spacing.1");
        assert_eq!(tokens[3].token_type, "dimension");
    }

    #[test]
    fn flatten_reports_non_object_nodes() {
        let value = json!({"color": {"surface": "not-an-object"}});
        let (tokens, problems) = flatten_value(&value, "fixture.json");
        assert!(tokens.is_empty());
        assert_eq!(problems.len(), 1);
        assert!(problems[0].contains("color.surface"));
    }

    #[test]
    fn flatten_reports_non_object_root() {
        let (tokens, problems) = flatten_value(&json!("just a string"), "fixture.json");
        assert!(tokens.is_empty());
        assert_eq!(problems.len(), 1);
        assert!(problems[0].contains("(root)"));
    }

    #[test]
    fn leaf_without_type_is_unknown() {
        let value = json!({"color": {"x": {"$value": "#ffffff"}}});
        let (tokens, _) = flatten_value(&value, "fixture.json");
        assert_eq!(tokens[0].token_type, "unknown");
    }

    #[test]
    fn numeric_values_render_as_text() {
        let value = json!({"font": {"weight": {"bold": {"$type": "fontWeight", "$value": 700}}}});
        let (tokens, _) = flatten_value(&value, "fixture.json");
        assert_eq!(tokens[0].value, "700");
        let value = json!({"font": {"lh": {"normal": {"$type": "number", "$value": 1.5}}}});
        let (tokens, _) = flatten_value(&value, "fixture.json");
        assert_eq!(tokens[0].value, "1.5");
    }

    #[test]
    fn reference_extraction_finds_exact_and_embedded() {
        assert_eq!(
            extract_references("{color.neutral.100}"),
            vec!["color.neutral.100".to_string()]
        );
        assert_eq!(
            extract_references("1px solid {color.border.default}"),
            vec!["color.border.default".to_string()]
        );
        assert!(extract_references("#ffffff").is_empty());
        assert!(extract_references("{unclosed").is_empty());
        assert!(extract_references("{}").is_empty());
    }

    #[test]
    fn is_reference_requires_the_whole_value() {
        assert!(is_reference("{color.neutral.100}"));
        assert!(!is_reference("1px solid {color.border.default}"));
        assert!(!is_reference("#ffffff"));
    }

    #[test]
    fn css_variable_names_match_tokens_css() {
        assert_eq!(path_to_css_var("color.surface.default"), "color-surface-default");
        assert_eq!(
            path_to_css_variable("color.text.muted"),
            "--color-text-muted"
        );
    }

    #[test]
    fn merge_prefers_later_files() {
        let base = TokenFile {
            file: PathBuf::from("base.json"),
            tokens: vec![Token {
                path: "color.surface.default".to_string(),
                token_type: "color".to_string(),
                value: "#ffffff".to_string(),
                source: "base.json".to_string(),
            }],
        };
        let over = TokenFile {
            file: PathBuf::from("over.json"),
            tokens: vec![Token {
                path: "color.surface.default".to_string(),
                token_type: "color".to_string(),
                value: "#000000".to_string(),
                source: "over.json".to_string(),
            }],
        };
        let view = merge_into_view(&[&base, &over]);
        assert_eq!(view["color.surface.default"].value, "#000000");
        assert_eq!(view["color.surface.default"].source, "over.json");
    }

    #[test]
    fn theme_override_counts_match_the_dashboard() {
        let mut sources = TokenSources::default();
        sources.semantic_dark.tokens = vec![
            Token { path: "color.a".to_string(), token_type: "color".to_string(), value: "#000000".to_string(), source: "dark".to_string() },
            Token { path: "color.b".to_string(), token_type: "color".to_string(), value: "#111111".to_string(), source: "dark".to_string() },
        ];
        sources.themes.insert(
            "ocean".to_string(),
            TokenFile {
                file: PathBuf::from("ocean.json"),
                tokens: vec![Token {
                    path: "color.c".to_string(),
                    token_type: "color".to_string(),
                    value: "#222222".to_string(),
                    source: "ocean".to_string(),
                }],
            },
        );
        let counts = theme_override_counts(&sources);
        assert_eq!(counts.len(), 2);
        assert_eq!(counts[0], ("dark".to_string(), "Dark".to_string(), 2));
        assert_eq!(counts[1], ("ocean".to_string(), "Ocean".to_string(), 1));
    }
}
