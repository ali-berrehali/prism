//! Token validation: references, cycles, and `$type` checks.
//!
//! `validate` answers three questions about the token sources, per
//! theme view (light, dark, and every file in `tokens/themes/`):
//!
//! 1. **Does every `{path}` reference resolve?** A reference must
//!    name a token that exists in the same view. A dangling reference
//!    is reported with the token that carries it and the missing path.
//! 2. **Is the reference graph acyclic?** Token A may reference token
//!    B, but a chain that returns to A can never resolve. Cycles are
//!    reported as the full chain, for example
//!    `color.a -> color.b -> color.a`.
//! 3. **Does every `$type` match its `$value`?** A `color` token must
//!    hold a hex colour (or a reference to one); a `dimension` must
//!    hold a length; a `fontWeight` must hold a weight; a `number`
//!    must hold a number. Unknown `$type` values and leaves missing
//!    `$type` or `$value` are reported too.
//!
//! A reference is not type-checked against its target's type here:
//! the value check runs on the reference itself (a reference is a
//! valid value for any type), and the target's own type check runs
//! when that token is visited. What *is* checked is that the target
//! exists, so a reference to a mistyped or missing token still fails
//! loudly at the point of use.

use crate::tokens::{
    extract_references, has_reference, is_reference, Token, TokenSources, TokenView,
};
use std::collections::{BTreeSet, HashMap};

/// Severity of a validation problem. Everything the validator
/// reports is an error today — there are no warnings — but the field
/// exists so a future lint tier can be added without changing the
/// output shape.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Severity {
    Error,
    Warning,
}

/// One problem found in the token sources.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Issue {
    /// Which theme view the problem was found in (`light`, `dark`,
    /// `sunset`, ...).
    pub view: String,
    /// The token that carries the problem, or an empty string for
    /// view-level problems such as a reference cycle.
    pub path: String,
    /// The file the offending token came from.
    pub source: String,
    /// Short machine-stable code: `unresolved-reference`,
    /// `reference-cycle`, `invalid-type`, `unknown-type`,
    /// `missing-type`, `missing-value`, `invalid-value`.
    pub code: String,
    /// Human-readable explanation, naming the token path and the
    /// offending value.
    pub message: String,
    /// Severity of the problem.
    pub severity: Severity,
}

impl Issue {
    fn error(view: &str, path: &str, source: &str, code: &str, message: String) -> Issue {
        Issue {
            view: view.to_string(),
            path: path.to_string(),
            source: source.to_string(),
            code: code.to_string(),
            message,
            severity: Severity::Error,
        }
    }
}

/// The outcome of validating every view.
#[derive(Debug, Default)]
pub struct ValidationReport {
    /// Every problem found, in deterministic order (view, then path).
    pub issues: Vec<Issue>,
    /// Tokens examined across all views.
    pub tokens_checked: usize,
    /// Views examined (`light`, `dark`, plus themes).
    pub views_checked: usize,
    /// References resolved across all views.
    pub references_checked: usize,
}

impl ValidationReport {
    /// True when no error-severity issue was found.
    pub fn is_valid(&self) -> bool {
        !self.issues.iter().any(|issue| issue.severity == Severity::Error)
    }

    /// Issues of one code, in report order.
    pub fn issues_of(&self, code: &str) -> Vec<&Issue> {
        self.issues.iter().filter(|issue| issue.code == code).collect()
    }

    /// Count of error-severity issues.
    pub fn error_count(&self) -> usize {
        self.issues
            .iter()
            .filter(|issue| issue.severity == Severity::Error)
            .count()
    }
}

/// The `$type` values the validator understands, with the rule each
/// one applies to a literal (non-reference) value.
pub const KNOWN_TYPES: [&str; 5] = ["color", "dimension", "fontFamily", "fontWeight", "number"];

/// True when a string is a well-formed hex colour: `#rgb`, `#rrggbb`,
/// or `#rrggbbaa`.
pub fn is_hex_color(value: &str) -> bool {
    let digits = match value.strip_prefix('#') {
        Some(digits) => digits,
        None => return false,
    };
    matches!(digits.len(), 3 | 6 | 8) && digits.chars().all(|c| c.is_ascii_hexdigit())
}

/// True when a string is a well-formed dimension: a number with an
/// optional CSS length unit (`px`, `rem`, `em`, `%`, `vh`, `vw`,
/// `ch`, `ex`, `pt`, `cm`, `mm`, `in`), or a bare number.
pub fn is_dimension(value: &str) -> bool {
    let units = [
        "px", "rem", "em", "%", "vh", "vw", "ch", "ex", "pt", "cm", "mm", "in",
    ];
    for unit in units {
        if let Some(number) = value.strip_suffix(unit) {
            return is_plain_number(number);
        }
    }
    is_plain_number(value)
}

/// True when a string parses as a finite decimal number.
pub fn is_plain_number(value: &str) -> bool {
    !value.is_empty() && value.parse::<f64>().map(f64::is_finite).unwrap_or(false)
}

/// True when a string is a plausible font-family value: non-empty
/// after trimming, and not just punctuation.
pub fn is_font_family(value: &str) -> bool {
    let trimmed = value.trim();
    !trimmed.is_empty() && trimmed.chars().any(|c| c.is_alphanumeric())
}

/// True when a string is a font weight: 100–900 in steps of 100, or a
/// CSS weight keyword.
pub fn is_font_weight(value: &str) -> bool {
    match value.trim() {
        "normal" | "bold" | "bolder" | "lighter" => true,
        other => match other.parse::<u32>() {
            Ok(weight) => (100..=900).contains(&weight) && weight % 100 == 0,
            Err(_) => false,
        },
    }
}

/// Check one literal value against its declared `$type`. Returns
/// `None` when the value is fine, or a description of what is wrong.
/// References are always fine here — their existence is checked
/// separately — as are empty values, which the missing-value check
/// reports instead.
pub fn check_typed_value(token_type: &str, value: &str) -> Option<String> {
    if has_reference(value) {
        return None;
    }
    if value.is_empty() {
        return None;
    }
    match token_type {
        "color" => {
            if is_hex_color(value) {
                None
            } else {
                Some(format!(
                    "expected a hex colour such as #rrggbb, got {value:?}"
                ))
            }
        }
        "dimension" => {
            if is_dimension(value) {
                None
            } else {
                Some(format!(
                    "expected a dimension such as 24px or 1.5rem, got {value:?}"
                ))
            }
        }
        "fontFamily" => {
            if is_font_family(value) {
                None
            } else {
                Some(format!("expected a non-empty font family, got {value:?}"))
            }
        }
        "fontWeight" => {
            if is_font_weight(value) {
                None
            } else {
                Some(format!(
                    "expected a font weight (100-900 or normal/bold), got {value:?}"
                ))
            }
        }
        "number" => {
            if is_plain_number(value) {
                None
            } else {
                Some(format!("expected a number, got {value:?}"))
            }
        }
        other => Some(format!("unknown $type {other:?}")),
    }
}

/// Validate one theme view: every token's references resolve, every
/// literal value matches its `$type`, and the reference graph has no
/// cycles. Issues are appended in deterministic order.
pub fn validate_view(view_name: &str, view: &TokenView, report: &mut ValidationReport) {
    report.views_checked += 1;
    report.tokens_checked += view.len();

    let mut paths: Vec<&String> = view.keys().collect();
    paths.sort();

    // Per-token checks: type, value shape, reference existence.
    for path in &paths {
        let token = &view[*path];
        validate_token(view_name, token, view, report);
    }

    // Graph check: cycles over the whole view.
    for issue in find_cycles(view_name, view) {
        report.issues.push(issue);
    }
}

fn validate_token(view_name: &str, token: &Token, view: &TokenView, report: &mut ValidationReport) {
    if token.token_type == "unknown" {
        report.issues.push(Issue::error(
            view_name,
            &token.path,
            &token.source,
            "missing-type",
            format!(
                "token {} has no $type; every DTCG leaf must declare one",
                token.path
            ),
        ));
    } else if !KNOWN_TYPES.contains(&token.token_type.as_str()) {
        report.issues.push(Issue::error(
            view_name,
            &token.path,
            &token.source,
            "unknown-type",
            format!(
                "token {} declares unknown $type {:?}; known types are {}",
                token.path,
                token.token_type,
                KNOWN_TYPES.join(", ")
            ),
        ));
    }

    if token.value.is_empty() {
        report.issues.push(Issue::error(
            view_name,
            &token.path,
            &token.source,
            "missing-value",
            format!("token {} has no $value", token.path),
        ));
        return;
    }

    if let Some(problem) = check_typed_value(&token.token_type, &token.value) {
        // A mistyped reference target is not this token's fault, but a
        // literal of the wrong shape is.
        if !is_reference(&token.value) {
            report.issues.push(Issue::error(
                view_name,
                &token.path,
                &token.source,
                "invalid-value",
                format!("token {}: {problem}", token.path),
            ));
        }
    }

    for reference in extract_references(&token.value) {
        report.references_checked += 1;
        if !view.contains_key(&reference) {
            report.issues.push(Issue::error(
                view_name,
                &token.path,
                &token.source,
                "unresolved-reference",
                format!(
                    "token {} references {{{reference}}} which does not exist in the {view_name} view",
                    token.path
                ),
            ));
        }
    }
}

/// Find reference cycles in one view with depth-first search.
///
/// Each token is visited once; the recursion stack holds the chain
/// being explored, so a back edge reports the exact cycle. A cycle
/// is reported once per distinct set of tokens in the cycle, in
/// canonical rotation (starting at the alphabetically first path),
/// so repeated runs produce identical output.
pub fn find_cycles(view_name: &str, view: &TokenView) -> Vec<Issue> {
    let mut issues = Vec::new();
    // 0 = unvisited, 1 = on the current stack, 2 = finished.
    let mut state: HashMap<&str, u8> = HashMap::new();
    let mut stack: Vec<&str> = Vec::new();
    let mut seen_cycles: BTreeSet<Vec<String>> = BTreeSet::new();

    let mut paths: Vec<&str> = view.keys().map(String::as_str).collect();
    paths.sort_unstable();
    for path in paths {
        visit(
            path,
            view,
            view_name,
            &mut state,
            &mut stack,
            &mut seen_cycles,
            &mut issues,
        );
    }
    issues
}

fn visit<'v>(
    path: &'v str,
    view: &'v TokenView,
    view_name: &str,
    state: &mut HashMap<&'v str, u8>,
    stack: &mut Vec<&'v str>,
    seen_cycles: &mut BTreeSet<Vec<String>>,
    issues: &mut Vec<Issue>,
) {
    state.insert(path, 1);
    stack.push(path);
    let token = match view.get(path) {
        Some(token) => token,
        None => {
            stack.pop();
            state.insert(path, 2);
            return;
        }
    };
    let mut targets = extract_references(&token.value);
    targets.sort();
    targets.dedup();
    for target in targets {
        if !view.contains_key(&target) {
            continue; // Unresolved references are reported elsewhere.
        }
        // Borrow the key stored in the view itself, so the recursion
        // state holds references that live as long as the view.
        let target = view.get_key_value(&target).map(|(key, _)| key.as_str()).unwrap();
        match state.get(target).copied().unwrap_or(0) {
            1 => {
                // Back edge: the cycle is the stack slice from the
                // target to the top.
                if let Some(position) = stack.iter().position(|item| *item == target) {
                    let mut cycle: Vec<String> =
                        stack[position..].iter().map(|item| item.to_string()).collect();
                    cycle.push(target.to_string());
                    let canonical = canonical_cycle(&cycle);
                    if seen_cycles.insert(canonical.clone()) {
                        let chain = canonical.join(" -> ");
                        issues.push(Issue::error(
                            view_name,
                            "",
                            &token.source,
                            "reference-cycle",
                            format!("reference cycle detected: {chain}"),
                        ));
                    }
                }
            }
            0 => visit(target, view, view_name, state, stack, seen_cycles, issues),
            _ => {}
        }
    }
    stack.pop();
    state.insert(path, 2);
}

/// Rotate a cycle so it starts at its alphabetically smallest path,
/// keeping the direction, so the same cycle always prints the same way.
fn canonical_cycle(cycle: &[String]) -> Vec<String> {
    if cycle.is_empty() {
        return Vec::new();
    }
    // The stored cycle repeats its first element at the end.
    let body = &cycle[..cycle.len() - 1];
    let smallest = body
        .iter()
        .enumerate()
        .min_by(|(_, a), (_, b)| a.cmp(b))
        .map(|(index, _)| index)
        .unwrap_or(0);
    let mut rotated: Vec<String> = body[smallest..]
        .iter()
        .chain(body[..smallest].iter())
        .cloned()
        .collect();
    rotated.push(rotated[0].clone());
    rotated
}

/// Validate every view built from a loaded set of sources.
pub fn validate_sources(sources: &TokenSources) -> ValidationReport {
    let views = crate::tokens::build_views(sources);
    let mut report = ValidationReport::default();
    let mut names: Vec<&String> = views.keys().collect();
    names.sort();
    for name in names {
        validate_view(name, &views[name], &mut report);
    }
    report.issues.sort_by(|a, b| {
        (a.view.clone(), a.path.clone(), a.code.clone()).cmp(&(b.view.clone(), b.path.clone(), b.code.clone()))
    });
    report
}

/// Validate a single flat map of tokens as one view. Used by tests
/// and by callers that already merged their own theme.
pub fn validate_token_map(view_name: &str, tokens: &[Token]) -> ValidationReport {
    let mut view = TokenView::new();
    for token in tokens {
        view.insert(token.path.clone(), token.clone());
    }
    let mut report = ValidationReport::default();
    validate_view(view_name, &view, &mut report);
    report
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tokens::Token;

    fn token(path: &str, token_type: &str, value: &str) -> Token {
        Token {
            path: path.to_string(),
            token_type: token_type.to_string(),
            value: value.to_string(),
            source: "test.json".to_string(),
        }
    }

    fn valid_tokens() -> Vec<Token> {
        vec![
            token("color.neutral.100", "color", "#f1f5f9"),
            token("color.surface.default", "color", "{color.neutral.100}"),
            token("spacing.1", "dimension", "4px"),
        ]
    }

    #[test]
    fn valid_tokens_pass() {
        let report = validate_token_map("light", &valid_tokens());
        assert!(report.is_valid(), "unexpected issues: {:?}", report.issues);
        assert_eq!(report.tokens_checked, 3);
        assert_eq!(report.references_checked, 1);
    }

    #[test]
    fn unresolved_reference_is_reported_with_path() {
        let tokens = vec![token("color.surface.default", "color", "{color.missing.500}")];
        let report = validate_token_map("light", &tokens);
        assert!(!report.is_valid());
        assert_eq!(report.issues.len(), 1);
        assert_eq!(report.issues[0].code, "unresolved-reference");
        assert!(report.issues[0].message.contains("color.surface.default"));
        assert!(report.issues[0].message.contains("color.missing.500"));
    }

    #[test]
    fn self_reference_is_a_cycle() {
        let tokens = vec![token("color.a", "color", "{color.a}")];
        let report = validate_token_map("light", &tokens);
        assert_eq!(report.issues_of("reference-cycle").len(), 1);
        assert!(report.issues[0].message.contains("color.a -> color.a"));
    }

    #[test]
    fn two_token_cycle_is_reported_once() {
        let tokens = vec![
            token("color.a", "color", "{color.b}"),
            token("color.b", "color", "{color.a}"),
            token("color.c", "color", "{color.a}"),
        ];
        let report = validate_token_map("light", &tokens);
        let cycles = report.issues_of("reference-cycle");
        assert_eq!(cycles.len(), 1);
        assert!(cycles[0].message.contains("color.a -> color.b -> color.a"));
    }

    #[test]
    fn three_token_cycle_reports_the_full_chain() {
        let tokens = vec![
            token("color.a", "color", "{color.b}"),
            token("color.b", "color", "{color.c}"),
            token("color.c", "color", "{color.a}"),
        ];
        let report = validate_token_map("light", &tokens);
        let cycles = report.issues_of("reference-cycle");
        assert_eq!(cycles.len(), 1);
        assert_eq!(
            cycles[0].message,
            "reference cycle detected: color.a -> color.b -> color.c -> color.a"
        );
    }

    #[test]
    fn diamond_references_are_not_cycles() {
        let tokens = vec![
            token("color.base", "color", "#ffffff"),
            token("color.left", "color", "{color.base}"),
            token("color.right", "color", "{color.base}"),
            token("color.top", "color", "{color.left}"),
        ];
        let report = validate_token_map("light", &tokens);
        assert!(report.is_valid());
    }

    #[test]
    fn cycle_does_not_also_report_unresolved() {
        let tokens = vec![
            token("color.a", "color", "{color.b}"),
            token("color.b", "color", "{color.a}"),
        ];
        let report = validate_token_map("light", &tokens);
        assert_eq!(report.issues.len(), 1);
    }

    #[test]
    fn bad_hex_is_invalid_for_color() {
        let tokens = vec![token("color.bad", "color", "red")];
        let report = validate_token_map("light", &tokens);
        assert_eq!(report.issues_of("invalid-value").len(), 1);
    }

    #[test]
    fn short_and_alpha_hex_are_valid() {
        for value in ["#fff", "#ffffff", "#ffffffff", "#FFF", "#0f172a"] {
            let tokens = vec![token("color.x", "color", value)];
            let report = validate_token_map("light", &tokens);
            assert!(report.is_valid(), "{value} should be valid");
        }
    }

    #[test]
    fn hex_with_bad_digits_is_invalid() {
        for value in ["#ff", "#ffff", "#gggggg", "ffffff", "#12345g"] {
            let tokens = vec![token("color.x", "color", value)];
            let report = validate_token_map("light", &tokens);
            assert!(!report.is_valid(), "{value} should be invalid");
        }
    }

    #[test]
    fn dimension_values_are_checked() {
        for value in ["0px", "4px", "1.5rem", "100%", "2em", "12"] {
            let tokens = vec![token("spacing.1", "dimension", value)];
            assert!(validate_token_map("light", &tokens).is_valid(), "{value}");
        }
        for value in ["big", "4pixels", "px", ""] {
            if value.is_empty() {
                continue; // Empty is a missing-value issue, tested below.
            }
            let tokens = vec![token("spacing.1", "dimension", value)];
            assert!(!validate_token_map("light", &tokens).is_valid(), "{value}");
        }
    }

    #[test]
    fn font_weight_values_are_checked() {
        for value in ["100", "400", "700", "900", "normal", "bold"] {
            let tokens = vec![token("font.weight.bold", "fontWeight", value)];
            assert!(validate_token_map("light", &tokens).is_valid(), "{value}");
        }
        for value in ["50", "950", "1000", "heavy", "450"] {
            let tokens = vec![token("font.weight.bold", "fontWeight", value)];
            assert!(!validate_token_map("light", &tokens).is_valid(), "{value}");
        }
    }

    #[test]
    fn number_values_are_checked() {
        let tokens = vec![token("font.lh.normal", "number", "1.5")];
        assert!(validate_token_map("light", &tokens).is_valid());
        let tokens = vec![token("font.lh.normal", "number", "one and a half")];
        assert!(!validate_token_map("light", &tokens).is_valid());
    }

    #[test]
    fn font_family_must_be_non_empty() {
        let tokens = vec![token(
            "font.family.sans",
            "fontFamily",
            "ui-sans-serif, system-ui, sans-serif",
        )];
        assert!(validate_token_map("light", &tokens).is_valid());
        let tokens = vec![token("font.family.sans", "fontFamily", "   ")];
        assert!(!validate_token_map("light", &tokens).is_valid());
    }

    #[test]
    fn unknown_type_is_reported() {
        let tokens = vec![token("color.x", "gradient", "#ffffff")];
        let report = validate_token_map("light", &tokens);
        assert_eq!(report.issues_of("unknown-type").len(), 1);
    }

    #[test]
    fn missing_type_is_reported() {
        let tokens = vec![token("color.x", "unknown", "#ffffff")];
        let report = validate_token_map("light", &tokens);
        assert_eq!(report.issues_of("missing-type").len(), 1);
    }

    #[test]
    fn missing_value_is_reported() {
        let tokens = vec![token("color.x", "color", "")];
        let report = validate_token_map("light", &tokens);
        assert_eq!(report.issues_of("missing-value").len(), 1);
    }

    #[test]
    fn reference_is_valid_for_any_type() {
        let tokens = vec![
            token("color.neutral.100", "color", "#f1f5f9"),
            token("spacing.1", "dimension", "{color.neutral.100}"),
        ];
        // A reference is not shape-checked; only its existence matters.
        let report = validate_token_map("light", &tokens);
        assert!(report.is_valid());
    }

    #[test]
    fn embedded_reference_is_checked_for_existence() {
        let tokens = vec![token(
            "border.default",
            "color",
            "1px solid {color.missing.500}",
        )];
        let report = validate_token_map("light", &tokens);
        assert_eq!(report.issues_of("unresolved-reference").len(), 1);
    }

    #[test]
    fn canonical_cycle_rotation_is_stable() {
        let cycle = vec![
            "color.c".to_string(),
            "color.a".to_string(),
            "color.b".to_string(),
            "color.c".to_string(),
        ];
        assert_eq!(
            canonical_cycle(&cycle),
            vec![
                "color.a".to_string(),
                "color.b".to_string(),
                "color.c".to_string(),
                "color.a".to_string()
            ]
        );
    }

    #[test]
    fn check_typed_value_helpers() {
        assert!(is_hex_color("#abc"));
        assert!(is_hex_color("#aabbcc"));
        assert!(is_hex_color("#aabbccdd"));
        assert!(!is_hex_color("abc"));
        assert!(!is_hex_color("#ab"));
        assert!(is_dimension("0px"));
        assert!(is_dimension("1.25rem"));
        assert!(is_dimension("50%"));
        assert!(!is_dimension("wide"));
        assert!(is_plain_number("1.5"));
        assert!(is_plain_number("-3"));
        assert!(!is_plain_number("1.5.2"));
        assert!(!is_plain_number(""));
        assert!(is_font_weight("400"));
        assert!(!is_font_weight("450"));
    }
}
