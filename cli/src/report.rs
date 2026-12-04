//! The combined report: validation + adoption + contrast in one run.
//!
//! `report` is the command a CI job runs: it loads the token
//! sources, validates every view, measures adoption over the source
//! tree, checks the contrast table against the resolved colours, and
//! prints one verdict. It exits non-zero when any of the three
//! checks fails, so it can gate a merge directly.
//!
//! The three checks are independent: a missing `data/` fixture fails
//! only the contrast leg, and a missing `src/` tree fails only the
//! adoption leg, while the other legs still run and report. The
//! report therefore always shows as much as could be measured, with
//! a `problems` entry naming whatever could not run.

use crate::adoption::{
    build_analytics_csv, compute_component_usage, compute_theme_coverage,
    compute_token_adoption, load_source_files, ComponentUsageRow, ThemeCoverageRow,
    TokenAdoption, TRACKED_COMPONENTS,
};
use crate::contrast::{check_contrast_from_root, ContrastReport, AA_RATIO, AGREEMENT_TOLERANCE};
use crate::output::{csv_line, format_percent, format_ratio, issue_json, to_json, Table};
use crate::tokens::{build_views, load_token_sources, semantic_color_tokens, theme_override_counts};
use crate::validate::{validate_sources, ValidationReport};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

/// Which output format a command should use.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OutputFormat {
    /// Plain human-readable text.
    Human,
    /// Pretty-printed JSON.
    Json,
    /// Comma-separated values (where the command defines one).
    Csv,
}

/// The three legs of the combined report, plus any leg that could
/// not run.
#[derive(Debug)]
pub struct FullReport {
    /// Repository root the report was run against.
    pub root: PathBuf,
    /// Token validation across all views.
    pub validation: ValidationReport,
    /// Token adoption, when the source tree could be scanned.
    pub adoption: Option<TokenAdoption>,
    /// Component usage, when the source tree could be scanned.
    pub component_usage: Vec<ComponentUsageRow>,
    /// Theme coverage rows (always available: they come from tokens).
    pub theme_coverage: Vec<ThemeCoverageRow>,
    /// Contrast-table check, when the fixtures could be loaded.
    pub contrast: Option<ContrastReport>,
    /// Legs that could not run, with the reason.
    pub problems: Vec<String>,
    /// Total semantic tokens measured for adoption.
    pub semantic_total: usize,
}

impl FullReport {
    /// True when every leg that ran passed and no leg failed to run.
    pub fn is_ok(&self) -> bool {
        if !self.validation.is_valid() {
            return false;
        }
        if let Some(adoption) = &self.adoption {
            let _ = adoption;
        } else {
            return false;
        }
        if let Some(contrast) = &self.contrast {
            if !contrast.is_ok() {
                return false;
            }
        } else {
            return false;
        }
        self.problems.is_empty()
    }

    /// One-line verdict: `ok` or the first failing leg.
    pub fn verdict(&self) -> &'static str {
        if self.is_ok() {
            "ok"
        } else {
            "failed"
        }
    }
}

/// Run all three legs against a repository root.
pub fn run_full_report(root: &Path) -> Result<FullReport, String> {
    let sources = load_token_sources(root)?;
    let validation = validate_sources(&sources);
    let semantic = semantic_color_tokens(&sources);
    let semantic_total = semantic.len();

    let views = build_views(&sources);
    let light = views.get("light");
    let mut theme_coverage = Vec::new();
    if light.is_some() {
        let themes = theme_override_counts(&sources);
        theme_coverage = compute_theme_coverage(semantic_total, &themes);
    }

    let mut problems = Vec::new();

    let src_dir = root.join("src");
    let (adoption, component_usage) = if src_dir.is_dir() {
        let files = load_source_files(&src_dir, root);
        if files.is_empty() {
            problems.push("no source files found under src/; adoption could not be measured".to_string());
            (None, Vec::new())
        } else {
            let adoption = compute_token_adoption(semantic, &files);
            let usage = compute_component_usage(&files, &TRACKED_COMPONENTS);
            (Some(adoption), usage)
        }
    } else {
        problems.push(format!(
            "src/ directory not found under {}; adoption could not be measured",
            root.display()
        ));
        (None, Vec::new())
    };

    let contrast = match check_contrast_from_root(root) {
        Ok(report) => Some(report),
        Err(err) => {
            problems.push(format!("contrast fixtures could not be checked: {err}"));
            None
        }
    };

    Ok(FullReport {
        root: root.to_path_buf(),
        validation,
        adoption,
        component_usage,
        theme_coverage,
        contrast,
        problems,
        semantic_total,
    })
}

// ---------------------------------------------------------------------------
// Validation rendering
// ---------------------------------------------------------------------------

/// Human-readable validation output.
pub fn render_validation_human(report: &ValidationReport) -> String {
    let mut out = String::new();
    if report.is_valid() {
        out.push_str(&format!(
            "Validation passed: {} tokens checked across {} views, {} references resolved, 0 issues.\n",
            report.tokens_checked, report.views_checked, report.references_checked
        ));
        return out;
    }
    out.push_str(&format!(
        "Validation failed: {} issue(s) across {} views ({} tokens, {} references).\n",
        report.error_count(),
        report.views_checked,
        report.tokens_checked,
        report.references_checked
    ));
    let mut table = Table::new();
    table.header(&["view", "token", "code", "message"]);
    for issue in &report.issues {
        table.row(&[
            issue.view.clone(),
            if issue.path.is_empty() { "-".to_string() } else { issue.path.clone() },
            issue.code.clone(),
            issue.message.clone(),
        ]);
    }
    out.push_str(&table.render());
    out
}

/// JSON validation output.
pub fn render_validation_json(report: &ValidationReport) -> String {
    let issues: Vec<Value> = report
        .issues
        .iter()
        .map(|issue| {
            issue_json(&issue.view, &issue.path, &issue.source, &issue.code, &issue.message)
        })
        .collect();
    to_json(&json!({
        "command": "validate",
        "ok": report.is_valid(),
        "summary": {
            "tokens_checked": report.tokens_checked,
            "views_checked": report.views_checked,
            "references_checked": report.references_checked,
            "issues": report.issues.len(),
        },
        "issues": issues,
    }))
}

/// CSV validation output: one line per issue.
pub fn render_validation_csv(report: &ValidationReport) -> String {
    let mut lines = vec![csv_line(&["view", "path", "source", "code", "message"])];
    for issue in &report.issues {
        lines.push(csv_line(&[
            &issue.view,
            &issue.path,
            &issue.source,
            &issue.code,
            &issue.message,
        ]));
    }
    lines.push(String::new());
    lines.join("\n")
}

// ---------------------------------------------------------------------------
// Adoption rendering
// ---------------------------------------------------------------------------

/// Human-readable adoption output.
pub fn render_adoption_human(
    adoption: &TokenAdoption,
    component_usage: &[ComponentUsageRow],
    theme_coverage: &[ThemeCoverageRow],
) -> String {
    let mut out = String::new();
    out.push_str(&format!(
        "Token adoption: {} of {} tokens used ({}).\n",
        adoption.used_count,
        adoption.total,
        format_percent(adoption.percent)
    ));
    let unused: Vec<&str> = adoption
        .rows
        .iter()
        .filter(|row| !row.used)
        .map(|row| row.path.as_str())
        .collect();
    if unused.is_empty() {
        out.push_str("Every semantic token is used.\n");
    } else {
        out.push_str(&format!("Unused tokens ({}): {}\n", unused.len(), unused.join(", ")));
    }
    out.push('\n');

    let mut table = Table::new();
    table.header(&["token", "used"]);
    for row in &adoption.rows {
        table.row(&[
            row.path.clone(),
            if row.used { "yes".to_string() } else { "no".to_string() },
        ]);
    }
    out.push_str(&table.render());
    out.push('\n');

    let total_usage: usize = component_usage.iter().map(|row| row.count).sum();
    out.push_str(&format!("Component usage: {total_usage} total.\n"));
    let mut usage_table = Table::new();
    usage_table.header(&["component", "usages"]);
    for row in component_usage {
        usage_table.row(&[row.name.clone(), row.count.to_string()]);
    }
    out.push_str(&usage_table.render());
    out.push('\n');

    if !theme_coverage.is_empty() {
        out.push_str("Theme coverage (overrides of the semantic base):\n");
        let mut coverage_table = Table::new();
        coverage_table.header(&["theme", "overrides", "coverage"]);
        for row in theme_coverage {
            coverage_table.row(&[
                row.name.clone(),
                format!("{}/{}", row.overrides, row.total),
                format_percent(row.percent),
            ]);
        }
        out.push_str(&coverage_table.render());
    }
    out
}

/// JSON adoption output.
pub fn render_adoption_json(
    adoption: &TokenAdoption,
    component_usage: &[ComponentUsageRow],
    theme_coverage: &[ThemeCoverageRow],
) -> String {
    let tokens: Vec<Value> = adoption
        .rows
        .iter()
        .map(|row| json!({ "path": row.path, "used": row.used }))
        .collect();
    let components: Vec<Value> = component_usage
        .iter()
        .map(|row| json!({ "name": row.name, "count": row.count }))
        .collect();
    let themes: Vec<Value> = theme_coverage
        .iter()
        .map(|row| {
            json!({
                "id": row.id,
                "name": row.name,
                "overrides": row.overrides,
                "total": row.total,
                "percent": row.percent,
            })
        })
        .collect();
    to_json(&json!({
        "command": "adoption",
        "ok": true,
        "summary": {
            "used": adoption.used_count,
            "total": adoption.total,
            "percent": adoption.percent,
        },
        "tokens": tokens,
        "components": components,
        "themes": themes,
    }))
}

/// CSV adoption output: the same rows the analytics page exports.
pub fn render_adoption_csv(
    adoption: &TokenAdoption,
    component_usage: &[ComponentUsageRow],
) -> String {
    build_analytics_csv(adoption, component_usage)
}

// ---------------------------------------------------------------------------
// Contrast rendering
// ---------------------------------------------------------------------------

/// Human-readable contrast output.
pub fn render_contrast_human(report: &ContrastReport) -> String {
    let mut out = String::new();
    out.push_str(&format!(
        "Contrast: {} pair(s) x {} theme(s) = {} check(s), max difference {:.4} (tolerance {:.2}), {} disagreement(s), {} AA failure(s).\n",
        report.pairs_checked,
        report.checks.len().checked_div(report.pairs_checked).unwrap_or(0),
        report.checks.len(),
        report.max_difference,
        AGREEMENT_TOLERANCE,
        report.disagreements,
        report.aa_failures,
    ));
    for problem in &report.problems {
        out.push_str(&format!("problem: {problem}\n"));
    }
    if report.is_ok() {
        out.push_str(&format!(
            "All {} checks agree with data/contrast-table.json within {:.2} and pass AA ({:.1}:1).\n",
            report.checks.len(),
            AGREEMENT_TOLERANCE,
            AA_RATIO
        ));
        return out;
    }
    let failing: Vec<&crate::contrast::PairCheck> = report
        .checks
        .iter()
        .filter(|check| !check.agrees || !check.passes_aa)
        .collect();
    if !failing.is_empty() {
        let mut table = Table::new();
        table.header(&["fg", "bg", "theme", "computed", "published", "diff", "AA"]);
        for check in failing {
            table.row(&[
                check.fg.clone(),
                check.bg.clone(),
                check.theme.clone(),
                format_ratio(check.computed),
                format_ratio(check.published),
                format!("{:.4}", check.difference),
                if check.passes_aa { "pass".to_string() } else { "FAIL".to_string() },
            ]);
        }
        out.push_str(&table.render());
    }
    out
}

/// JSON contrast output.
pub fn render_contrast_json(report: &ContrastReport) -> String {
    let checks: Vec<Value> = report
        .checks
        .iter()
        .map(|check| {
            json!({
                "fg": check.fg,
                "bg": check.bg,
                "theme": check.theme,
                "computed": crate::contrast::round_4dp(check.computed),
                "published": check.published,
                "difference": crate::contrast::round_4dp(check.difference),
                "agrees": check.agrees,
                "passes_aa": check.passes_aa,
            })
        })
        .collect();
    to_json(&json!({
        "command": "contrast",
        "ok": report.is_ok(),
        "summary": {
            "pairs_checked": report.pairs_checked,
            "checks": report.checks.len(),
            "max_difference": crate::contrast::round_4dp(report.max_difference),
            "tolerance": AGREEMENT_TOLERANCE,
            "disagreements": report.disagreements,
            "aa_failures": report.aa_failures,
        },
        "problems": report.problems,
        "checks": checks,
    }))
}

/// CSV contrast output: one line per pair per theme.
pub fn render_contrast_csv(report: &ContrastReport) -> String {
    let mut lines = vec![csv_line(&[
        "fg", "bg", "theme", "computed", "published", "difference", "agrees", "passes_aa",
    ])];
    for check in &report.checks {
        lines.push(csv_line(&[
            &check.fg,
            &check.bg,
            &check.theme,
            &format_ratio(check.computed),
            &format_ratio(check.published),
            &format!("{:.4}", check.difference),
            if check.agrees { "true" } else { "false" },
            if check.passes_aa { "true" } else { "false" },
        ]));
    }
    lines.push(String::new());
    lines.join("\n")
}

// ---------------------------------------------------------------------------
// Combined report rendering
// ---------------------------------------------------------------------------

/// Human-readable combined report.
pub fn render_full_report_human(report: &FullReport) -> String {
    let mut out = String::new();
    out.push_str(&format!(
        "Prism token report — {}\n\n",
        report.root.display()
    ));
    out.push_str(&render_validation_human(&report.validation));
    out.push('\n');
    match &report.adoption {
        Some(adoption) => {
            out.push_str(&render_adoption_human(
                adoption,
                &report.component_usage,
                &report.theme_coverage,
            ));
        }
        None => {
            out.push_str("Token adoption: could not be measured (see problems below).\n");
        }
    }
    out.push('\n');
    match &report.contrast {
        Some(contrast) => out.push_str(&render_contrast_human(contrast)),
        None => out.push_str("Contrast: could not be checked (see problems below).\n"),
    }
    if !report.problems.is_empty() {
        out.push('\n');
        out.push_str("Problems:\n");
        for problem in &report.problems {
            out.push_str(&format!("  - {problem}\n"));
        }
    }
    out.push('\n');
    out.push_str(&format!("Verdict: {}\n", report.verdict()));
    out
}

/// JSON combined report.
pub fn render_full_report_json(report: &FullReport) -> String {
    let adoption = report.adoption.as_ref().map(|adoption| {
        json!({
            "used": adoption.used_count,
            "total": adoption.total,
            "percent": adoption.percent,
            "rows": adoption.rows.iter().map(|row| json!({ "path": row.path, "used": row.used })).collect::<Vec<Value>>(),
        })
    });
    let components: Vec<Value> = report
        .component_usage
        .iter()
        .map(|row| json!({ "name": row.name, "count": row.count }))
        .collect();
    let themes: Vec<Value> = report
        .theme_coverage
        .iter()
        .map(|row| {
            json!({
                "id": row.id,
                "name": row.name,
                "overrides": row.overrides,
                "total": row.total,
                "percent": row.percent,
            })
        })
        .collect();
    let contrast = report.contrast.as_ref().map(|contrast| {
        json!({
            "pairs_checked": contrast.pairs_checked,
            "checks": contrast.checks.len(),
            "max_difference": crate::contrast::round_4dp(contrast.max_difference),
            "disagreements": contrast.disagreements,
            "aa_failures": contrast.aa_failures,
            "problems": contrast.problems,
        })
    });
    to_json(&json!({
        "command": "report",
        "ok": report.is_ok(),
        "verdict": report.verdict(),
        "validation": {
            "ok": report.validation.is_valid(),
            "tokens_checked": report.validation.tokens_checked,
            "views_checked": report.validation.views_checked,
            "references_checked": report.validation.references_checked,
            "issues": report.validation.issues.iter().map(|issue| {
                issue_json(&issue.view, &issue.path, &issue.source, &issue.code, &issue.message)
            }).collect::<Vec<Value>>(),
        },
        "adoption": adoption,
        "components": components,
        "themes": themes,
        "contrast": contrast,
        "problems": report.problems,
    }))
}

/// CSV combined report: the adoption rows followed by the contrast
/// rows, each under its own header.
pub fn render_full_report_csv(report: &FullReport) -> String {
    let mut out = String::new();
    if let Some(adoption) = &report.adoption {
        out.push_str(&render_adoption_csv(adoption, &report.component_usage));
    }
    if let Some(contrast) = &report.contrast {
        out.push_str(&render_contrast_csv(contrast));
    }
    out
}

/// The files a `report --csv` needs are adoption and contrast; a
/// report with neither leg measured is an empty CSV, so callers can
/// check for that.
pub fn full_report_csv_is_empty(report: &FullReport) -> bool {
    report.adoption.is_none() && report.contrast.is_none()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tokens::Token;
    use crate::validate::ValidationReport;

    fn sample_adoption() -> TokenAdoption {
        TokenAdoption {
            rows: vec![
                crate::adoption::TokenAdoptionRow {
                    path: "color.surface.default".to_string(),
                    used: true,
                },
                crate::adoption::TokenAdoptionRow {
                    path: "color.success.on".to_string(),
                    used: false,
                },
            ],
            used_count: 1,
            total: 2,
            percent: 50,
        }
    }

    #[test]
    fn validation_human_reports_a_pass() {
        let report = ValidationReport {
            issues: vec![],
            tokens_checked: 109,
            views_checked: 5,
            references_checked: 42,
        };
        let text = render_validation_human(&report);
        assert!(text.contains("Validation passed"));
        assert!(text.contains("109 tokens"));
        assert!(text.contains("5 views"));
    }

    #[test]
    fn validation_human_lists_issues_in_a_table() {
        let mut report = ValidationReport {
            tokens_checked: 3,
            views_checked: 1,
            ..Default::default()
        };
        report.issues.push(crate::validate::Issue {
            view: "light".to_string(),
            path: "color.surface.default".to_string(),
            source: "semantic.json".to_string(),
            code: "unresolved-reference".to_string(),
            message: "token color.surface.default references {color.missing.500}".to_string(),
            severity: crate::validate::Severity::Error,
        });
        let text = render_validation_human(&report);
        assert!(text.contains("Validation failed"));
        assert!(text.contains("unresolved-reference"));
        assert!(text.contains("color.surface.default"));
    }

    #[test]
    fn validation_json_is_valid_json() {
        let report = ValidationReport {
            issues: vec![],
            tokens_checked: 10,
            views_checked: 2,
            references_checked: 3,
        };
        let text = render_validation_json(&report);
        let parsed: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(parsed["command"], "validate");
        assert_eq!(parsed["ok"], true);
        assert_eq!(parsed["summary"]["tokens_checked"], 10);
    }

    #[test]
    fn validation_csv_has_a_header_and_one_row_per_issue() {
        let mut report = ValidationReport::default();
        report.issues.push(crate::validate::Issue {
            view: "dark".to_string(),
            path: "color.a".to_string(),
            source: "dark.json".to_string(),
            code: "unresolved-reference".to_string(),
            message: "missing {color.b}".to_string(),
            severity: crate::validate::Severity::Error,
        });
        let csv = render_validation_csv(&report);
        let lines: Vec<&str> = csv.lines().collect();
        assert_eq!(lines[0], "view,path,source,code,message");
        assert_eq!(lines.len(), 2);
        assert!(lines[1].contains("unresolved-reference"));
    }

    #[test]
    fn adoption_human_names_unused_tokens() {
        let adoption = sample_adoption();
        let text = render_adoption_human(&adoption, &[], &[]);
        assert!(text.contains("1 of 2 tokens used (50%)"));
        assert!(text.contains("color.success.on"));
        assert!(text.contains("Unused tokens (1)"));
    }

    #[test]
    fn adoption_json_is_valid_json() {
        let adoption = sample_adoption();
        let text = render_adoption_json(&adoption, &[], &[]);
        let parsed: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(parsed["summary"]["percent"], 50);
        assert_eq!(parsed["tokens"][1]["used"], false);
    }

    #[test]
    fn contrast_human_reports_a_pass() {
        let mut report = ContrastReport {
            pairs_checked: 1,
            ..Default::default()
        };
        report.checks.push(crate::contrast::PairCheck {
            fg: "color-text-default".to_string(),
            bg: "color-surface-default".to_string(),
            theme: "light".to_string(),
            computed: 17.8525,
            published: 17.8525,
            difference: 0.0,
            agrees: true,
            passes_aa: true,
        });
        let text = render_contrast_human(&report);
        assert!(text.contains("1 check(s)"));
        assert!(text.contains("All 1 checks agree"));
    }

    #[test]
    fn contrast_json_is_valid_json() {
        let report = ContrastReport::default();
        let text = render_contrast_json(&report);
        let parsed: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(parsed["command"], "contrast");
        assert_eq!(parsed["ok"], true);
    }

    #[test]
    fn full_report_json_verdict_ok_when_all_legs_pass() {
        let report = FullReport {
            root: PathBuf::from("/repo"),
            validation: ValidationReport::default(),
            adoption: Some(sample_adoption()),
            component_usage: vec![],
            theme_coverage: vec![],
            contrast: Some(ContrastReport::default()),
            problems: vec![],
            semantic_total: 2,
        };
        assert!(report.is_ok());
        assert_eq!(report.verdict(), "ok");
        let text = render_full_report_json(&report);
        let parsed: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(parsed["verdict"], "ok");
        assert_eq!(parsed["adoption"]["percent"], 50);
    }

    #[test]
    fn full_report_fails_when_a_leg_is_missing() {
        let report = FullReport {
            root: PathBuf::from("/repo"),
            validation: ValidationReport::default(),
            adoption: None,
            component_usage: vec![],
            theme_coverage: vec![],
            contrast: Some(ContrastReport::default()),
            problems: vec!["no src/".to_string()],
            semantic_total: 0,
        };
        assert!(!report.is_ok());
        assert_eq!(report.verdict(), "failed");
    }

    #[test]
    fn full_report_csv_empty_detection() {
        let report = FullReport {
            root: PathBuf::from("/repo"),
            validation: ValidationReport::default(),
            adoption: None,
            component_usage: vec![],
            theme_coverage: vec![],
            contrast: None,
            problems: vec![],
            semantic_total: 0,
        };
        assert!(full_report_csv_is_empty(&report));
        let text = render_full_report_csv(&report);
        assert_eq!(text, "");
    }

    #[test]
    fn token_helpers_used_by_report() {
        let token = Token {
            path: "color.surface.default".to_string(),
            token_type: "color".to_string(),
            value: "#ffffff".to_string(),
            source: "x".to_string(),
        };
        assert_eq!(token.path, "color.surface.default");
    }
}
