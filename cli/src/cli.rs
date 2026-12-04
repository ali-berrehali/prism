//! Command-line interface: argument parsing, repository discovery,
//! and command dispatch.
//!
//! Argument parsing is standard-library only — no argument-parser
//! dependency — because the surface is small and fixed:
//!
//! ```text
//! prism-tokens [--root <dir>] [--json | --csv] <command>
//! prism-tokens --help
//! prism-tokens --version
//! ```
//!
//! Commands:
//!
//! * `validate` — reference resolution, cycle detection, `$type`
//!   checks over every theme view.
//! * `adoption` — token adoption, component usage, theme coverage
//!   from the `src/` tree.
//! * `contrast` — recompute the 34 contrast pairs from
//!   `data/resolved-colors.json` and compare with
//!   `data/contrast-table.json`.
//! * `report` — all three legs, one verdict.
//!
//! Global flags may appear before or after the command. `--json`
//! and `--csv` are mutually exclusive. Exit codes: 0 when the
//! checks pass, 1 when a check fails, 2 when the CLI itself could
//! not run (bad flags, missing repository, unreadable input).

use crate::adoption::{compute_component_usage, compute_theme_coverage, compute_token_adoption, load_source_files, TRACKED_COMPONENTS};
use crate::contrast::check_contrast_from_root;
use crate::output::to_json;
use crate::report::{
    render_adoption_csv, render_adoption_human, render_adoption_json, render_contrast_csv,
    render_contrast_human, render_contrast_json, render_full_report_csv,
    render_full_report_human, render_full_report_json, render_validation_csv,
    render_validation_human, render_validation_json, run_full_report, OutputFormat,
};
use crate::tokens::{load_token_sources, semantic_color_tokens, theme_override_counts};
use crate::validate::validate_sources;
use crate::{EXIT_CHECK_FAILED, EXIT_USAGE_ERROR, VERSION};
use serde_json::json;
use std::env;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

/// The parsed command line.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Args {
    /// Repository root to work against.
    pub root: PathBuf,
    /// Requested output format.
    pub format: OutputFormat,
    /// The command to run.
    pub command: Command,
}

/// The four commands, plus the two informational pseudo-commands.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Command {
    Validate,
    Adoption,
    Contrast,
    Report,
    Help,
    Version,
}

/// Usage text printed for `--help` and for usage errors.
pub const USAGE: &str = "prism-tokens — Prism design-system token validator

Usage:
  prism-tokens [--root <dir>] [--json | --csv] <command>
  prism-tokens --help
  prism-tokens --version

Commands:
  validate   Check every token reference resolves, find reference
             cycles, and verify every $type matches its $value, in
             every theme view (light, dark, sunset, ocean, forest).
  adoption   Measure semantic token adoption, component usage, and
             theme coverage by scanning the src/ tree.
  contrast   Recompute the 34 WCAG contrast pairs from
             data/resolved-colors.json and check them against
             data/contrast-table.json (agreement within 0.01, AA 4.5:1).
  report     Run validate, adoption, and contrast together and print
             one verdict. Exit code is non-zero when any leg fails.

Options:
  --root <dir>   Repository root (default: current directory, or the
                 nearest parent containing tokens/primitives/color.json).
  --json         Machine-readable JSON output.
  --csv          Machine-readable CSV output (validate, adoption,
                 contrast, report).
  --help         Print this help and exit.
  --version      Print the version and exit.

Exit codes:
  0  all checks passed
  1  a check failed (validation issue, contrast disagreement, AA failure)
  2  usage error or unreadable input
";

/// Parse the process arguments into an [`Args`].
///
/// The first element (the program name) is skipped. Flags may appear
/// before or after the command; the command itself is the first
/// non-flag argument. Unknown flags, missing flag values, a missing
/// command, more than one command, and `--json` together with `--csv`
/// are all usage errors.
pub fn parse_args(argv: &[String]) -> Result<Args, String> {
    let mut root: Option<PathBuf> = None;
    let mut format = OutputFormat::Human;
    let mut command: Option<Command> = None;
    let mut i = 0;
    while i < argv.len() {
        let arg = &argv[i];
        match arg.as_str() {
            "--help" | "-h" => {
                return Ok(Args {
                    root: PathBuf::from("."),
                    format,
                    command: Command::Help,
                });
            }
            "--version" | "-V" => {
                return Ok(Args {
                    root: PathBuf::from("."),
                    format,
                    command: Command::Version,
                });
            }
            "--json" => {
                if format == OutputFormat::Csv {
                    return Err("--json and --csv are mutually exclusive".to_string());
                }
                format = OutputFormat::Json;
            }
            "--csv" => {
                if format == OutputFormat::Json {
                    return Err("--json and --csv are mutually exclusive".to_string());
                }
                format = OutputFormat::Csv;
            }
            "--root" => {
                i += 1;
                let value = argv
                    .get(i)
                    .ok_or_else(|| "--root needs a directory argument".to_string())?;
                root = Some(PathBuf::from(value));
            }
            other if other.starts_with("--root=") => {
                let value = &other["--root=".len()..];
                if value.is_empty() {
                    return Err("--root needs a directory argument".to_string());
                }
                root = Some(PathBuf::from(value));
            }
            other if other.starts_with('-') => {
                return Err(format!("unknown option: {other}"));
            }
            other => {
                if command.is_some() {
                    return Err(format!("unexpected extra argument: {other}"));
                }
                command = Some(match other {
                    "validate" => Command::Validate,
                    "adoption" => Command::Adoption,
                    "contrast" => Command::Contrast,
                    "report" => Command::Report,
                    _ => return Err(format!("unknown command: {other}")),
                });
            }
        }
        i += 1;
    }
    let command = match command {
        Some(command) => command,
        None => return Err("no command given".to_string()),
    };
    let root = match root {
        Some(root) => root,
        None => discover_root(&env::current_dir().map_err(|err| err.to_string())?),
    };
    Ok(Args { root, format, command })
}

/// Find the repository root: the current directory, or the nearest
/// parent containing `tokens/primitives/color.json`. When no parent
/// qualifies, the current directory is returned and the command
/// fails later with a clear "cannot read" error naming the file.
pub fn discover_root(start: &Path) -> PathBuf {
    let mut current = Some(start.to_path_buf());
    while let Some(dir) = current {
        if dir.join("tokens/primitives/color.json").is_file() {
            return dir;
        }
        current = dir.parent().map(Path::to_path_buf);
    }
    start.to_path_buf()
}

/// Run the parsed command, printing to stdout. Returns the process
/// exit code.
pub fn run(args: &Args) -> ExitCode {
    match args.command {
        Command::Help => {
            print!("{USAGE}");
            ExitCode::from(0)
        }
        Command::Version => {
            println!("prism-tokens {VERSION}");
            ExitCode::from(0)
        }
        Command::Validate => run_validate(&args.root, args.format),
        Command::Adoption => run_adoption(&args.root, args.format),
        Command::Contrast => run_contrast(&args.root, args.format),
        Command::Report => run_report(&args.root, args.format),
    }
}

/// Print a usage error to stderr and return exit code 2.
pub fn usage_error(message: &str) -> ExitCode {
    eprintln!("prism-tokens: error: {message}\n");
    eprintln!("{USAGE}");
    ExitCode::from(EXIT_USAGE_ERROR as u8)
}

/// Print a runtime error as JSON when the format is JSON, so scripts
/// parsing stdout still get a well-formed object.
fn runtime_error_json(command: &str, message: &str) -> String {
    to_json(&json!({
        "command": command,
        "ok": false,
        "error": message,
    }))
}

fn run_validate(root: &Path, format: OutputFormat) -> ExitCode {
    let sources = match load_token_sources(root) {
        Ok(sources) => sources,
        Err(err) => {
            return fail("validate", format, &err);
        }
    };
    let report = validate_sources(&sources);
    let text = match format {
        OutputFormat::Human => render_validation_human(&report),
        OutputFormat::Json => render_validation_json(&report),
        OutputFormat::Csv => render_validation_csv(&report),
    };
    print!("{text}");
    if report.is_valid() {
        ExitCode::from(0)
    } else {
        ExitCode::from(EXIT_CHECK_FAILED as u8)
    }
}

fn run_adoption(root: &Path, format: OutputFormat) -> ExitCode {
    let sources = match load_token_sources(root) {
        Ok(sources) => sources,
        Err(err) => {
            return fail("adoption", format, &err);
        }
    };
    let src_dir = root.join("src");
    if !src_dir.is_dir() {
        return fail(
            "adoption",
            format,
            &format!("src/ directory not found under {}", root.display()),
        );
    }
    let files = load_source_files(&src_dir, root);
    if files.is_empty() {
        return fail(
            "adoption",
            format,
            "no source files found under src/; nothing to measure",
        );
    }
    let semantic = semantic_color_tokens(&sources);
    let adoption = compute_token_adoption(semantic, &files);
    let component_usage = compute_component_usage(&files, &TRACKED_COMPONENTS);
    let theme_coverage = compute_theme_coverage(
        semantic.len(),
        &theme_override_counts(&sources),
    );
    let text = match format {
        OutputFormat::Human => render_adoption_human(&adoption, &component_usage, &theme_coverage),
        OutputFormat::Json => render_adoption_json(&adoption, &component_usage, &theme_coverage),
        OutputFormat::Csv => render_adoption_csv(&adoption, &component_usage),
    };
    print!("{text}");
    ExitCode::from(0)
}

fn run_contrast(root: &Path, format: OutputFormat) -> ExitCode {
    let report = match check_contrast_from_root(root) {
        Ok(report) => report,
        Err(err) => {
            return fail("contrast", format, &err);
        }
    };
    let text = match format {
        OutputFormat::Human => render_contrast_human(&report),
        OutputFormat::Json => render_contrast_json(&report),
        OutputFormat::Csv => render_contrast_csv(&report),
    };
    print!("{text}");
    if report.is_ok() {
        ExitCode::from(0)
    } else {
        ExitCode::from(EXIT_CHECK_FAILED as u8)
    }
}

fn run_report(root: &Path, format: OutputFormat) -> ExitCode {
    let report = match run_full_report(root) {
        Ok(report) => report,
        Err(err) => {
            return fail("report", format, &err);
        }
    };
    let text = match format {
        OutputFormat::Human => render_full_report_human(&report),
        OutputFormat::Json => render_full_report_json(&report),
        OutputFormat::Csv => render_full_report_csv(&report),
    };
    print!("{text}");
    if report.is_ok() {
        ExitCode::from(0)
    } else {
        ExitCode::from(EXIT_CHECK_FAILED as u8)
    }
}

/// Report a command that could not run at all (missing files,
/// unreadable input). Human output goes to stderr with exit code 2;
/// JSON output is a well-formed error object on stdout.
fn fail(command: &str, format: OutputFormat, message: &str) -> ExitCode {
    match format {
        OutputFormat::Json => {
            print!("{}", runtime_error_json(command, message));
        }
        _ => {
            eprintln!("prism-tokens: error: {message}");
        }
    }
    ExitCode::from(EXIT_USAGE_ERROR as u8)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(text: &str) -> Vec<String> {
        text.split_whitespace().map(str::to_string).collect()
    }

    #[test]
    fn parse_validate_command() {
        let parsed = parse_args(&args("validate")).unwrap();
        assert_eq!(parsed.command, Command::Validate);
        assert_eq!(parsed.format, OutputFormat::Human);
    }

    #[test]
    fn parse_flags_before_and_after_the_command() {
        let parsed = parse_args(&args("--json validate")).unwrap();
        assert_eq!(parsed.format, OutputFormat::Json);
        let parsed = parse_args(&args("validate --json")).unwrap();
        assert_eq!(parsed.format, OutputFormat::Json);
        let parsed = parse_args(&args("--root /tmp/repo report --csv")).unwrap();
        assert_eq!(parsed.command, Command::Report);
        assert_eq!(parsed.format, OutputFormat::Csv);
        assert_eq!(parsed.root, PathBuf::from("/tmp/repo"));
    }

    #[test]
    fn parse_root_equals_form() {
        let parsed = parse_args(&args("--root=/tmp/repo adoption")).unwrap();
        assert_eq!(parsed.root, PathBuf::from("/tmp/repo"));
    }

    #[test]
    fn parse_help_and_version_short_circuit() {
        assert_eq!(parse_args(&args("--help")).unwrap().command, Command::Help);
        assert_eq!(parse_args(&args("-h")).unwrap().command, Command::Help);
        assert_eq!(parse_args(&args("--version")).unwrap().command, Command::Version);
        assert_eq!(parse_args(&args("-V")).unwrap().command, Command::Version);
    }

    #[test]
    fn parse_rejects_unknown_command() {
        assert!(parse_args(&args("frobnicate")).is_err());
    }

    #[test]
    fn parse_rejects_unknown_option() {
        assert!(parse_args(&args("--fancy validate")).is_err());
        assert!(parse_args(&args("-x validate")).is_err());
    }

    #[test]
    fn parse_rejects_missing_command() {
        assert!(parse_args(&[]).is_err());
        assert!(parse_args(&args("--json")).is_err());
    }

    #[test]
    fn parse_rejects_two_commands() {
        assert!(parse_args(&args("validate adoption")).is_err());
    }

    #[test]
    fn parse_rejects_json_and_csv_together() {
        assert!(parse_args(&args("--json --csv validate")).is_err());
        assert!(parse_args(&args("--csv --json validate")).is_err());
    }

    #[test]
    fn parse_rejects_bare_root_flag() {
        assert!(parse_args(&args("--root")).is_err());
        assert!(parse_args(&args("--root= validate")).is_err());
    }

    #[test]
    fn discover_root_finds_the_repo_from_a_subdirectory() {
        let dir = std::env::temp_dir().join("prism-tokens-discover-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("tokens/primitives")).unwrap();
        std::fs::create_dir_all(dir.join("src/app")).unwrap();
        std::fs::write(dir.join("tokens/primitives/color.json"), "{}").unwrap();
        let found = discover_root(&dir.join("src/app"));
        assert_eq!(found, dir);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn discover_root_returns_the_start_when_nothing_matches() {
        let dir = std::env::temp_dir().join("prism-tokens-discover-miss");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(discover_root(&dir), dir);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn usage_text_names_all_commands() {
        assert!(USAGE.contains("validate"));
        assert!(USAGE.contains("adoption"));
        assert!(USAGE.contains("contrast"));
        assert!(USAGE.contains("report"));
        assert!(USAGE.contains("--root"));
        assert!(USAGE.contains("--json"));
        assert!(USAGE.contains("--csv"));
    }
}
