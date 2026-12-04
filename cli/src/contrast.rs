//! WCAG contrast: relative luminance, ratios, and the canonical
//! contrast table.
//!
//! The formula here is the same one as `src/lib/contrast.ts`, so the
//! CLI reproduces the TypeScript numbers exactly:
//!
//! * relative luminance of `#rrggbb`, with the sRGB linearisation
//!   threshold at 0.03928 and the 2.4 exponent,
//! * channel weights 0.2126 (red), 0.7152 (green), 0.0722 (blue),
//! * ratio `(lighter + 0.05) / (darker + 0.05)`.
//!
//! The `contrast` command does not recompute the table from the token
//! sources — that is the checker page's job. Instead it audits the
//! canonical fixtures the repository already publishes:
//!
//! * `data/resolved-colors.json` — theme to CSS-variable to hex, 74
//!   tokens in each of the light, dark, and sunset themes,
//! * `data/contrast-table.json` — the 34 text-on-fill pairs the
//!   system stands behind, with the ratio per theme rounded to four
//!   decimals.
//!
//! For every pair in every theme it recomputes the ratio from the
//! resolved colours and asserts agreement with the published number
//! within 0.01, and asserts the ratio meets the WCAG 2.2 AA threshold
//! of 4.5:1 for normal text. Any disagreement or AA failure is a
//! check failure: either the table is stale or the colours changed
//! without the table being regenerated.

use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

/// WCAG 2.2 AA threshold for normal text.
pub const AA_RATIO: f64 = 4.5;

/// Maximum allowed absolute difference between a recomputed ratio
/// and the published table value.
pub const AGREEMENT_TOLERANCE: f64 = 0.01;

/// The three themes the contrast fixtures cover.
pub const CONTRAST_THEMES: [&str; 3] = ["light", "dark", "sunset"];

/// One text-on-fill pair from the contrast table.
#[derive(Debug, Clone, PartialEq)]
pub struct ContrastPair {
    /// Foreground token as a CSS variable name without leading dashes,
    /// for example `color-text-default`.
    pub fg: String,
    /// Background token, same shape.
    pub bg: String,
    /// The design intent that makes the pairing a real candidate.
    pub intent: String,
    /// Published ratio per theme, as printed in the table.
    pub ratios: BTreeMap<String, f64>,
}

/// Resolved colours: theme id to CSS-variable name to hex value.
pub type ResolvedColors = BTreeMap<String, BTreeMap<String, String>>;

/// One pair's check in one theme.
#[derive(Debug, Clone, PartialEq)]
pub struct PairCheck {
    /// Foreground token.
    pub fg: String,
    /// Background token.
    pub bg: String,
    /// Theme id.
    pub theme: String,
    /// Ratio recomputed from the resolved colours.
    pub computed: f64,
    /// Ratio published in the table.
    pub published: f64,
    /// Absolute difference between computed and published.
    pub difference: f64,
    /// Whether the difference is within [`AGREEMENT_TOLERANCE`].
    pub agrees: bool,
    /// Whether the computed ratio meets [`AA_RATIO`].
    pub passes_aa: bool,
}

/// The outcome of checking the whole contrast table.
#[derive(Debug, Default)]
pub struct ContrastReport {
    /// One check per pair per theme (34 pairs x 3 themes = 102).
    pub checks: Vec<PairCheck>,
    /// Pairs the table lists.
    pub pairs_checked: usize,
    /// Checks whose recomputed ratio disagrees with the table.
    pub disagreements: usize,
    /// Checks whose computed ratio is below the AA threshold.
    pub aa_failures: usize,
    /// Largest absolute difference observed, across all checks.
    pub max_difference: f64,
    /// Problems loading the fixtures or resolving a pair's colours
    /// (missing theme, missing token, malformed hex).
    pub problems: Vec<String>,
}

impl ContrastReport {
    /// True when every check agrees with the table, every pair passes
    /// AA, and no fixture problem was found.
    pub fn is_ok(&self) -> bool {
        self.disagreements == 0 && self.aa_failures == 0 && self.problems.is_empty()
    }

    /// The worst disagreement, if any.
    pub fn worst_disagreement(&self) -> Option<&PairCheck> {
        self.checks
            .iter()
            .filter(|check| !check.agrees)
            .max_by(|a, b| a.difference.partial_cmp(&b.difference).unwrap_or(std::cmp::Ordering::Equal))
    }
}

/// Parse a hex colour into its red, green, and blue channels.
///
/// Accepts `#rgb`, `#rrggbb`, and `#rrggbbaa` (the alpha channel is
/// ignored: tokens are opaque fills). Anything else is an error
/// naming the offending value.
pub fn parse_hex(hex: &str) -> Result<(u8, u8, u8), String> {
    let digits = hex
        .strip_prefix('#')
        .ok_or_else(|| format!("colour {hex:?} does not start with '#'"))?;
    let expanded = match digits.len() {
        3 => {
            let chars: Vec<char> = digits.chars().collect();
            format!(
                "{0}{0}{1}{1}{2}{2}",
                chars[0], chars[1], chars[2]
            )
        }
        6 => digits.to_string(),
        8 => digits[..6].to_string(),
        other => {
            return Err(format!(
                "colour {hex:?} has {other} hex digits; expected 3, 6, or 8"
            ));
        }
    };
    if !expanded.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!("colour {hex:?} contains non-hex digits"));
    }
    let red = u8::from_str_radix(&expanded[0..2], 16).map_err(|_| format!("colour {hex:?} is not parseable"))?;
    let green = u8::from_str_radix(&expanded[2..4], 16).map_err(|_| format!("colour {hex:?} is not parseable"))?;
    let blue = u8::from_str_radix(&expanded[4..6], 16).map_err(|_| format!("colour {hex:?} is not parseable"))?;
    Ok((red, green, blue))
}

/// WCAG 2.2 relative luminance of a `#rrggbb` colour.
///
/// Each channel is linearised (values at or below 0.03928 divide by
/// 12.92, the rest use the 2.4 power curve) and combined with the
/// 0.2126 / 0.7152 / 0.0722 weights.
pub fn luminance(hex: &str) -> Result<f64, String> {
    let (red, green, blue) = parse_hex(hex)?;
    let linear = |channel: u8| {
        let value = channel as f64 / 255.0;
        if value <= 0.03928 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        }
    };
    Ok(0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue))
}

/// WCAG contrast ratio between two `#rrggbb` colours, in the range
/// 1.0 (identical) to 21.0 (black on white).
pub fn contrast_ratio(fg: &str, bg: &str) -> Result<f64, String> {
    let fg_luminance = luminance(fg)?;
    let bg_luminance = luminance(bg)?;
    let lighter = fg_luminance.max(bg_luminance);
    let darker = fg_luminance.min(bg_luminance);
    Ok((lighter + 0.05) / (darker + 0.05))
}

/// Round a ratio to four decimal places, matching the published
/// table's precision.
pub fn round_4dp(value: f64) -> f64 {
    (value * 10_000.0).round() / 10_000.0
}

/// Load `data/resolved-colors.json`: theme id to CSS-variable name
/// to hex value.
pub fn load_resolved_colors(path: &Path) -> Result<ResolvedColors, String> {
    let text = fs::read_to_string(path)
        .map_err(|err| format!("cannot read {}: {err}", path.display()))?;
    let parsed: Value = serde_json::from_str(&text)
        .map_err(|err| format!("cannot parse {} as JSON: {err}", path.display()))?;
    let root = parsed
        .as_object()
        .ok_or_else(|| format!("{}: expected a JSON object at the root", path.display()))?;
    let mut out: ResolvedColors = BTreeMap::new();
    for (theme, theme_value) in root {
        let theme_object = theme_value.as_object().ok_or_else(|| {
            format!("{}: theme {theme:?} is not an object", path.display())
        })?;
        let mut colours = BTreeMap::new();
        for (name, value) in theme_object {
            let hex = value.as_str().ok_or_else(|| {
                format!(
                    "{}: theme {theme:?} token {name:?} is not a string",
                    path.display()
                )
            })?;
            colours.insert(name.clone(), hex.to_string());
        }
        out.insert(theme.clone(), colours);
    }
    Ok(out)
}

/// Load `data/contrast-table.json`: the list of pairs with their
/// published ratios.
pub fn load_contrast_table(path: &Path) -> Result<Vec<ContrastPair>, String> {
    let text = fs::read_to_string(path)
        .map_err(|err| format!("cannot read {}: {err}", path.display()))?;
    let parsed: Value = serde_json::from_str(&text)
        .map_err(|err| format!("cannot parse {} as JSON: {err}", path.display()))?;
    let pairs = parsed
        .get("pairs")
        .and_then(|pairs| pairs.as_array())
        .ok_or_else(|| format!("{}: expected an object with a \"pairs\" array", path.display()))?;
    let mut out = Vec::new();
    for (index, pair) in pairs.iter().enumerate() {
        let fg = pair
            .get("fg")
            .and_then(|value| value.as_str())
            .ok_or_else(|| format!("{}: pair {index} has no string \"fg\"", path.display()))?;
        let bg = pair
            .get("bg")
            .and_then(|value| value.as_str())
            .ok_or_else(|| format!("{}: pair {index} has no string \"bg\"", path.display()))?;
        let intent = pair
            .get("intent")
            .and_then(|value| value.as_str())
            .unwrap_or("")
            .to_string();
        let ratios_value = pair
            .get("ratios")
            .and_then(|value| value.as_object())
            .ok_or_else(|| format!("{}: pair {index} has no \"ratios\" object", path.display()))?;
        let mut ratios = BTreeMap::new();
        for (theme, ratio) in ratios_value {
            let ratio = ratio.as_f64().ok_or_else(|| {
                format!(
                    "{}: pair {index} ratio for theme {theme:?} is not a number",
                    path.display()
                )
            })?;
            ratios.insert(theme.clone(), ratio);
        }
        out.push(ContrastPair {
            fg: fg.to_string(),
            bg: bg.to_string(),
            intent,
            ratios,
        });
    }
    Ok(out)
}

/// Check every pair in every theme against the resolved colours.
///
/// A pair is skipped (and recorded as a problem) when its theme,
/// foreground, or background is missing from the resolved colours,
/// or when a colour does not parse. Everything else produces one
/// [`PairCheck`] per pair per theme.
pub fn check_contrast_table(
    resolved: &ResolvedColors,
    pairs: &[ContrastPair],
) -> ContrastReport {
    let mut report = ContrastReport {
        pairs_checked: pairs.len(),
        ..Default::default()
    };

    for pair in pairs {
        let mut themes: Vec<&String> = pair.ratios.keys().collect();
        themes.sort();
        for theme in themes {
            let Some(theme_colours) = resolved.get(theme) else {
                report.problems.push(format!(
                    "pair {} on {}: theme {theme:?} is missing from the resolved colours",
                    pair.fg, pair.bg
                ));
                continue;
            };
            let Some(fg_hex) = theme_colours.get(&pair.fg) else {
                report.problems.push(format!(
                    "pair {} on {}: foreground token {:?} is missing from theme {theme:?}",
                    pair.fg, pair.bg, pair.fg
                ));
                continue;
            };
            let Some(bg_hex) = theme_colours.get(&pair.bg) else {
                report.problems.push(format!(
                    "pair {} on {}: background token {:?} is missing from theme {theme:?}",
                    pair.fg, pair.bg, pair.bg
                ));
                continue;
            };
            let published = pair.ratios[theme];
            let computed = match contrast_ratio(fg_hex, bg_hex) {
                Ok(ratio) => ratio,
                Err(err) => {
                    report.problems.push(format!(
                        "pair {} on {} in theme {theme:?}: {err}",
                        pair.fg, pair.bg
                    ));
                    continue;
                }
            };
            let difference = (computed - published).abs();
            report.max_difference = report.max_difference.max(difference);
            let agrees = difference <= AGREEMENT_TOLERANCE;
            let passes_aa = computed >= AA_RATIO;
            if !agrees {
                report.disagreements += 1;
            }
            if !passes_aa {
                report.aa_failures += 1;
            }
            report.checks.push(PairCheck {
                fg: pair.fg.clone(),
                bg: pair.bg.clone(),
                theme: theme.clone(),
                computed,
                published,
                difference,
                agrees,
                passes_aa,
            });
        }
    }

    report
}

/// Load both fixtures from a repository root and check the table.
/// The fixtures live in `data/` next to `tokens/`.
pub fn check_contrast_from_root(root: &Path) -> Result<ContrastReport, String> {
    let resolved = load_resolved_colors(&root.join("data/resolved-colors.json"))?;
    let pairs = load_contrast_table(&root.join("data/contrast-table.json"))?;
    Ok(check_contrast_table(&resolved, &pairs))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn resolved_pair(fg_hex: &str, bg_hex: &str) -> (ResolvedColors, Vec<ContrastPair>) {
        let mut light = BTreeMap::new();
        light.insert("color-text-default".to_string(), fg_hex.to_string());
        light.insert("color-surface-default".to_string(), bg_hex.to_string());
        let mut resolved = BTreeMap::new();
        resolved.insert("light".to_string(), light);
        let mut ratios = BTreeMap::new();
        ratios.insert("light".to_string(), 17.8525);
        let pairs = vec![ContrastPair {
            fg: "color-text-default".to_string(),
            bg: "color-surface-default".to_string(),
            intent: "Body text on the default surface.".to_string(),
            ratios,
        }];
        (resolved, pairs)
    }

    #[test]
    fn hex_parsing_handles_all_forms() {
        assert_eq!(parse_hex("#ffffff").unwrap(), (255, 255, 255));
        assert_eq!(parse_hex("#000000").unwrap(), (0, 0, 0));
        assert_eq!(parse_hex("#fff").unwrap(), (255, 255, 255));
        assert_eq!(parse_hex("#0f172a").unwrap(), (15, 23, 42));
        assert_eq!(parse_hex("#ffffffff").unwrap(), (255, 255, 255));
        assert!(parse_hex("ffffff").is_err());
        assert!(parse_hex("#ff").is_err());
        assert!(parse_hex("#gggggg").is_err());
        assert!(parse_hex("#12345").is_err());
    }

    #[test]
    fn luminance_of_black_and_white() {
        assert!((luminance("#000000").unwrap() - 0.0).abs() < 1e-12);
        assert!((luminance("#ffffff").unwrap() - 1.0).abs() < 1e-9);
    }

    #[test]
    fn luminance_matches_the_typescript_formula() {
        // #0f172a (neutral-900): the TypeScript luminance is 0.0088...
        let lum = luminance("#0f172a").unwrap();
        assert!((lum - 0.0088).abs() < 0.0005, "luminance was {lum}");
        // Mid grey #64748b.
        let lum = luminance("#64748b").unwrap();
        assert!((lum - 0.1706).abs() < 0.0005, "luminance was {lum}");
    }

    #[test]
    fn contrast_ratio_extremes() {
        assert!((contrast_ratio("#000000", "#ffffff").unwrap() - 21.0).abs() < 1e-9);
        assert!((contrast_ratio("#ffffff", "#ffffff").unwrap() - 1.0).abs() < 1e-9);
        // Order does not matter.
        let a = contrast_ratio("#0f172a", "#f8fafc").unwrap();
        let b = contrast_ratio("#f8fafc", "#0f172a").unwrap();
        assert!((a - b).abs() < 1e-12);
    }

    #[test]
    fn contrast_ratio_matches_the_published_table_value() {
        // Light theme: text-default #0f172a on surface-default #ffffff
        // is published as 17.8525 in data/contrast-table.json.
        let ratio = contrast_ratio("#0f172a", "#ffffff").unwrap();
        assert!(
            (ratio - 17.8525).abs() < 0.001,
            "ratio was {ratio}, expected about 17.8525"
        );
        // Dark theme: text-default #f8fafc on surface-default #0f172a
        // is published as 17.0629.
        let ratio = contrast_ratio("#f8fafc", "#0f172a").unwrap();
        assert!(
            (ratio - 17.0629).abs() < 0.001,
            "ratio was {ratio}, expected about 17.0629"
        );
    }

    #[test]
    fn rounding_to_four_decimals() {
        assert_eq!(round_4dp(17.85251), 17.8525);
        assert_eq!(round_4dp(4.49995), 4.5);
        assert_eq!(round_4dp(1.0), 1.0);
    }

    #[test]
    fn agreement_within_tolerance_passes() {
        // #0f172a on #ffffff computes to 17.8525 (published).
        let (resolved, pairs) = resolved_pair("#0f172a", "#ffffff");
        let report = check_contrast_table(&resolved, &pairs);
        assert!(report.is_ok());
        assert_eq!(report.checks.len(), 1);
        assert!(report.checks[0].agrees);
        assert!(report.checks[0].passes_aa);
        assert!(report.max_difference < 0.001);
    }

    #[test]
    fn disagreement_beyond_tolerance_fails() {
        let (resolved, mut pairs) = resolved_pair("#0f172a", "#ffffff");
        pairs[0].ratios.insert("light".to_string(), 12.0);
        let report = check_contrast_table(&resolved, &pairs);
        assert!(!report.is_ok());
        assert_eq!(report.disagreements, 1);
        assert_eq!(report.aa_failures, 0);
        assert!(report.worst_disagreement().is_some());
    }

    #[test]
    fn aa_failure_is_reported_separately() {
        // #94a3b8 on #ffffff is about 2.3:1 — well below AA.
        let (resolved, mut pairs) = resolved_pair("#94a3b8", "#ffffff");
        let ratio = contrast_ratio("#94a3b8", "#ffffff").unwrap();
        pairs[0].ratios.insert("light".to_string(), round_4dp(ratio));
        let report = check_contrast_table(&resolved, &pairs);
        assert!(!report.is_ok());
        assert_eq!(report.aa_failures, 1);
        assert_eq!(report.disagreements, 0);
        assert!(!report.checks[0].passes_aa);
    }

    #[test]
    fn missing_token_is_a_problem_not_a_panic() {
        let (resolved, mut pairs) = resolved_pair("#0f172a", "#ffffff");
        pairs[0].bg = "color-missing-token".to_string();
        let report = check_contrast_table(&resolved, &pairs);
        assert!(!report.is_ok());
        assert_eq!(report.problems.len(), 1);
        assert!(report.problems[0].contains("color-missing-token"));
        assert!(report.checks.is_empty());
    }

    #[test]
    fn missing_theme_is_a_problem() {
        let (resolved, mut pairs) = resolved_pair("#0f172a", "#ffffff");
        pairs[0].ratios.insert("sunset".to_string(), 10.0);
        let report = check_contrast_table(&resolved, &pairs);
        assert_eq!(report.problems.len(), 1);
        assert!(report.problems[0].contains("sunset"));
    }

    #[test]
    fn unparseable_colour_is_a_problem() {
        let (resolved, pairs) = resolved_pair("not-a-colour", "#ffffff");
        let report = check_contrast_table(&resolved, &pairs);
        assert_eq!(report.problems.len(), 1);
        assert!(report.checks.is_empty());
    }

    #[test]
    fn fixture_loading_reads_the_real_shape() {
        let dir = std::env::temp_dir().join("prism-tokens-contrast-test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join("resolved.json"),
            r##"{"light": {"color-text-default": "#0f172a", "color-surface-default": "#ffffff"}}"##,
        )
        .unwrap();
        fs::write(
            dir.join("table.json"),
            r##"{"pairs": [{"fg": "color-text-default", "bg": "color-surface-default", "intent": "Body text.", "ratios": {"light": 17.8525}}]}"##,
        )
        .unwrap();
        let resolved = load_resolved_colors(&dir.join("resolved.json")).unwrap();
        let pairs = load_contrast_table(&dir.join("table.json")).unwrap();
        assert_eq!(resolved["light"].len(), 2);
        assert_eq!(pairs.len(), 1);
        let report = check_contrast_table(&resolved, &pairs);
        assert!(report.is_ok());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn fixture_loading_rejects_bad_shapes() {
        let dir = std::env::temp_dir().join("prism-tokens-contrast-bad-test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("bad.json"), r#"{"pairs": "not an array"}"#).unwrap();
        assert!(load_contrast_table(&dir.join("bad.json")).is_err());
        fs::write(dir.join("bad2.json"), r#"[1, 2]"#).unwrap();
        assert!(load_resolved_colors(&dir.join("bad2.json")).is_err());
        assert!(load_resolved_colors(&dir.join("missing.json")).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
