//! Integration tests: the compiled `prism-tokens` binary against
//! small fixture repositories built in a temporary directory.
//!
//! Two fixture repos are built:
//!
//! * a **good** repo — valid tokens, used semantic tokens, a correct
//!   contrast table — where every command exits 0;
//! * a **broken** repo — an unresolved reference, a reference cycle,
//!   and a bad hex value — where `validate` and `report` exit 1 and
//!   name the offending tokens.
//!
//! The fixtures are written by the tests themselves (no checked-in
//! JSON blobs to drift), and each test works in its own directory
//! under the system temp dir so tests can run in parallel.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

fn binary() -> PathBuf {
    PathBuf::from(env!("CARGO_BIN_EXE_prism-tokens"))
}

fn run_cli(repo: &Path, args: &[&str]) -> (i32, String, String) {
    let mut command = Command::new(binary());
    command.arg("--root").arg(repo);
    for arg in args {
        command.arg(arg);
    }
    let output = command.output().expect("failed to run prism-tokens");
    let code = output.status.code().unwrap_or(-1);
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    (code, stdout, stderr)
}

fn write(path: &Path, content: &str) {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, content).unwrap();
}

fn fixture_dir(name: &str) -> PathBuf {
    // Unique per call: tests run in parallel and each rebuilds its
    // own repo, so a shared directory name would race.
    static COUNTER: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let serial = COUNTER.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    let dir = std::env::temp_dir().join(format!(
        "prism-tokens-it-{name}-{}-{serial}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// A minimal but complete token set: 2 primitives, 2 semantic
/// tokens, no overrides.
fn write_good_tokens(repo: &Path) {
    write(
        &repo.join("tokens/primitives/color.json"),
        "{\"color\": {\"neutral\": {\"100\": {\"$type\": \"color\", \"$value\": \"#f1f5f9\"}, \"900\": {\"$type\": \"color\", \"$value\": \"#0f172a\"}}}}",
    );
    write(
        &repo.join("tokens/primitives/dimension.json"),
        "{\"spacing\": {\"1\": {\"$type\": \"dimension\", \"$value\": \"4px\"}}}",
    );
    write(
        &repo.join("tokens/semantic/color.json"),
        "{\"color\": {\"surface\": {\"default\": {\"$type\": \"color\", \"$value\": \"{color.neutral.100}\"}}, \"text\": {\"default\": {\"$type\": \"color\", \"$value\": \"{color.neutral.900}\"}}}}",
    );
    write(
        &repo.join("tokens/semantic/color.dark.json"),
        "{\"color\": {\"surface\": {\"default\": {\"$type\": \"color\", \"$value\": \"{color.neutral.900}\"}}}}",
    );
}

/// A source tree where `color.surface.default` is used (via the
/// `bg-surface` utility) and `color.text.default` is used via a
/// `var()` reference in the globals.css base layer.
fn write_good_src(repo: &Path) {
    write(
        &repo.join("src/components/Card.tsx"),
        "export function Card() {\n  return <div className=\"bg-surface\">hi</div>;\n}\n",
    );
    write(
        &repo.join("src/app/globals.css"),
        "@theme {\n  --color-surface: var(--color-surface-default);\n  --color-text: var(--color-text-default);\n}\n.base { color: var(--color-text-default); }\n",
    );
}

/// Contrast fixtures that agree: text #0f172a on surface #ffffff is
/// 17.8525, the same value as the real table's first light pair.
fn write_good_data(repo: &Path) {
    write(
        &repo.join("data/resolved-colors.json"),
        "{\"light\": {\"color-text-default\": \"#0f172a\", \"color-surface-default\": \"#ffffff\", \"color-neutral-100\": \"#f1f5f9\"}, \"dark\": {\"color-text-default\": \"#f8fafc\", \"color-surface-default\": \"#0f172a\", \"color-neutral-100\": \"#f1f5f9\"}, \"sunset\": {\"color-text-default\": \"#431407\", \"color-surface-default\": \"#fff7ed\", \"color-neutral-100\": \"#f1f5f9\"}}",
    );
    write(
        &repo.join("data/contrast-table.json"),
        "{\"pairs\": [{\"fg\": \"color-text-default\", \"bg\": \"color-surface-default\", \"intent\": \"Body text on the default surface.\", \"ratios\": {\"light\": 17.8525, \"dark\": 17.0629, \"sunset\": 14.7409}}]}",
    );
}

fn good_repo() -> PathBuf {
    let repo = fixture_dir("good");
    write_good_tokens(&repo);
    write_good_src(&repo);
    write_good_data(&repo);
    repo
}

#[test]
fn validate_passes_on_the_good_repo() {
    let repo = good_repo();
    let (code, stdout, stderr) = run_cli(&repo, &["validate"]);
    assert_eq!(code, 0, "stdout: {stdout}\nstderr: {stderr}");
    assert!(stdout.contains("Validation passed"));
    assert!(stdout.contains("views"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn validate_json_is_parseable_and_ok() {
    let repo = good_repo();
    let (code, stdout, _) = run_cli(&repo, &["validate", "--json"]);
    assert_eq!(code, 0);
    let parsed: serde_json::Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!(parsed["command"], "validate");
    assert_eq!(parsed["ok"], true);
    assert_eq!(parsed["issues"], serde_json::json!([]));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn adoption_reports_both_tokens_used() {
    let repo = good_repo();
    let (code, stdout, stderr) = run_cli(&repo, &["adoption"]);
    assert_eq!(code, 0, "stderr: {stderr}");
    // surface is used via the bg-surface utility; text is used via
    // the var(--color-text-default) in the globals.css base layer
    // (the @theme block itself is excluded, the base layer is not).
    assert!(stdout.contains("2 of 2 tokens used (100%)"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn adoption_json_lists_each_token_row() {
    let repo = good_repo();
    let (code, stdout, _) = run_cli(&repo, &["adoption", "--json"]);
    assert_eq!(code, 0);
    let parsed: serde_json::Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!(parsed["summary"]["total"], 2);
    assert_eq!(parsed["summary"]["used"], 2);
    assert_eq!(parsed["tokens"][0]["path"], "color.surface.default");
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn adoption_csv_matches_the_analytics_shape() {
    let repo = good_repo();
    let (code, stdout, _) = run_cli(&repo, &["adoption", "--csv"]);
    assert_eq!(code, 0);
    assert!(stdout.starts_with("section,token_or_component,used_or_count\n"));
    assert!(stdout.contains("token adoption,color.surface.default,used\n"));
    assert!(stdout.contains("component usage,Button,0\n"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn adoption_theme_block_is_excluded() {
    // A repo whose only mention of the tokens is inside @theme:
    // adoption must be 0%, proving the block is stripped.
    let repo = fixture_dir("theme-only");
    write_good_tokens(&repo);
    write(
        &repo.join("src/app/globals.css"),
        "@theme {\n  --color-surface: var(--color-surface-default);\n  --color-text: var(--color-text-default);\n}\n",
    );
    let (code, stdout, _) = run_cli(&repo, &["adoption"]);
    assert_eq!(code, 0);
    assert!(stdout.contains("0 of 2 tokens used (0%)"));
    assert!(stdout.contains("color.surface.default"));
    assert!(stdout.contains("color.text.default"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn contrast_agrees_with_the_good_table() {
    let repo = good_repo();
    let (code, stdout, stderr) = run_cli(&repo, &["contrast"]);
    assert_eq!(code, 0, "stdout: {stdout}\nstderr: {stderr}");
    assert!(stdout.contains("3 check(s)"));
    assert!(stdout.contains("All 3 checks agree"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn contrast_json_reports_max_difference() {
    let repo = good_repo();
    let (code, stdout, _) = run_cli(&repo, &["contrast", "--json"]);
    assert_eq!(code, 0);
    let parsed: serde_json::Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!(parsed["summary"]["disagreements"], 0);
    assert_eq!(parsed["summary"]["aa_failures"], 0);
    assert!(parsed["summary"]["max_difference"].as_f64().unwrap() < 0.01);
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn report_passes_on_the_good_repo() {
    let repo = good_repo();
    let (code, stdout, stderr) = run_cli(&repo, &["report"]);
    assert_eq!(code, 0, "stdout: {stdout}\nstderr: {stderr}");
    assert!(stdout.contains("Verdict: ok"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn report_json_verdict_is_ok() {
    let repo = good_repo();
    let (code, stdout, _) = run_cli(&repo, &["report", "--json"]);
    assert_eq!(code, 0);
    let parsed: serde_json::Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!(parsed["verdict"], "ok");
    assert_eq!(parsed["validation"]["ok"], true);
    assert_eq!(parsed["contrast"]["disagreements"], 0);
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn broken_repo_fails_validation_and_names_the_problems() {
    let repo = fixture_dir("broken");
    write(
        &repo.join("tokens/primitives/color.json"),
        "{\"color\": {\"neutral\": {\"100\": {\"$type\": \"color\", \"$value\": \"#f1f5f9\"}}}}",
    );
    write(
        &repo.join("tokens/primitives/dimension.json"),
        "{\"spacing\": {\"1\": {\"$type\": \"dimension\", \"$value\": \"4px\"}}}",
    );
    write(
        &repo.join("tokens/semantic/color.json"),
        "{\"color\": {\"surface\": {\"default\": {\"$type\": \"color\", \"$value\": \"{color.missing.500}\"}}, \"loop\": {\"a\": {\"$type\": \"color\", \"$value\": \"{color.loop.b}\"}, \"b\": {\"$type\": \"color\", \"$value\": \"{color.loop.a}\"}}, \"bad\": {\"hex\": {\"$type\": \"color\", \"$value\": \"not-a-colour\"}}}}",
    );
    let (code, stdout, _) = run_cli(&repo, &["validate"]);
    assert_eq!(code, 1, "stdout: {stdout}");
    assert!(stdout.contains("unresolved-reference"));
    assert!(stdout.contains("color.missing.500"));
    assert!(stdout.contains("reference-cycle"));
    assert!(stdout.contains("color.loop.a -> color.loop.b -> color.loop.a"));
    assert!(stdout.contains("invalid-value"));
    assert!(stdout.contains("color.bad.hex"));

    let (code, _, _) = run_cli(&repo, &["report"]);
    assert_eq!(code, 1);
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn stale_contrast_table_fails_contrast() {
    let repo = good_repo();
    write(
        &repo.join("data/contrast-table.json"),
        "{\"pairs\": [{\"fg\": \"color-text-default\", \"bg\": \"color-surface-default\", \"intent\": \"Body text.\", \"ratios\": {\"light\": 5.0, \"dark\": 17.0629, \"sunset\": 14.7409}}]}",
    );
    let (code, stdout, _) = run_cli(&repo, &["contrast"]);
    assert_eq!(code, 1);
    assert!(stdout.contains("1 disagreement(s)"));
    assert!(stdout.contains("color-text-default"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn below_aa_pair_fails_contrast() {
    let repo = good_repo();
    // A pair whose real ratio is about 2.3:1, published honestly.
    write(
        &repo.join("data/resolved-colors.json"),
        "{\"light\": {\"color-text-default\": \"#94a3b8\", \"color-surface-default\": \"#ffffff\"}, \"dark\": {\"color-text-default\": \"#94a3b8\", \"color-surface-default\": \"#ffffff\"}, \"sunset\": {\"color-text-default\": \"#94a3b8\", \"color-surface-default\": \"#ffffff\"}}",
    );
    write(
        &repo.join("data/contrast-table.json"),
        "{\"pairs\": [{\"fg\": \"color-text-default\", \"bg\": \"color-surface-default\", \"intent\": \"Muted text.\", \"ratios\": {\"light\": 2.3, \"dark\": 2.3, \"sunset\": 2.3}}]}",
    );
    let (code, stdout, _) = run_cli(&repo, &["contrast"]);
    assert_eq!(code, 1);
    assert!(stdout.contains("3 AA failure(s)"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn missing_repo_is_a_usage_error_not_a_panic() {
    let repo = std::env::temp_dir().join("prism-tokens-it-does-not-exist");
    let _ = fs::remove_dir_all(&repo);
    let (code, _, stderr) = run_cli(&repo, &["validate"]);
    assert_eq!(code, 2);
    assert!(stderr.contains("cannot read"));
    let (code, stdout, _) = run_cli(&repo, &["validate", "--json"]);
    assert_eq!(code, 2);
    let parsed: serde_json::Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!(parsed["ok"], false);
    assert!(parsed["error"].as_str().unwrap().contains("cannot read"));
}

#[test]
fn help_and_version_exit_zero() {
    let repo = good_repo();
    let (code, stdout, _) = run_cli(&repo, &["--help"]);
    assert_eq!(code, 0);
    assert!(stdout.contains("validate"));
    assert!(stdout.contains("adoption"));
    assert!(stdout.contains("contrast"));
    assert!(stdout.contains("report"));
    let (code, stdout, _) = run_cli(&repo, &["--version"]);
    assert_eq!(code, 0);
    assert!(stdout.contains("prism-tokens 0.3.0"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn unknown_command_is_a_usage_error() {
    let repo = good_repo();
    let (code, _, stderr) = run_cli(&repo, &["frobnicate"]);
    assert_eq!(code, 2);
    assert!(stderr.contains("unknown command"));
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn json_and_csv_together_are_a_usage_error() {
    let repo = good_repo();
    let (code, _, stderr) = run_cli(&repo, &["validate", "--json", "--csv"]);
    assert_eq!(code, 2);
    assert!(stderr.contains("mutually exclusive"));
    let _ = fs::remove_dir_all(&repo);
}
