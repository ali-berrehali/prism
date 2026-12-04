//! prism-tokens — the Prism design-system token validator.
//!
//! A small, dependency-light CLI (serde_json plus the standard library)
//! that works directly on the real design-token sources of the Prism
//! repository:
//!
//! * `tokens/primitives/*.json` — raw values with no semantic meaning.
//! * `tokens/semantic/*.json` — intent-based aliases over primitives.
//! * `tokens/themes/*.json` — per-theme overrides of semantic tokens.
//! * `data/resolved-colors.json` and `data/contrast-table.json` — the
//!   canonical fixtures the contrast command checks itself against.
//!
//! The library is organised so every command is a thin shell over a
//! pure, testable function:
//!
//! * [`tokens`] — DTCG parsing, flattening, and theme merging.
//! * [`validate`] — reference resolution, cycle detection, type checks.
//! * [`adoption`] — source-tree scanning, mirroring `src/lib/analytics.ts`.
//! * [`contrast`] — WCAG relative luminance and contrast ratios.
//! * [`report`] — the combined report and its output formats.
//!
//! Nothing in this crate reads from the network, writes to the token
//! sources, or depends on the Next.js application. It is a read-only
//! auditor: given a repository root it answers "are the tokens sound,
//! are they used, and do the published contrast numbers hold up?"

pub mod adoption;
pub mod cli;
pub mod contrast;
pub mod output;
pub mod report;
pub mod tokens;
pub mod validate;

/// The crate version, kept in step with the Prism package version.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Exit code used when a check ran and found a real problem.
pub const EXIT_CHECK_FAILED: i32 = 1;

/// Exit code used when the CLI itself could not run (bad flags, missing
/// files, unreadable input).
pub const EXIT_USAGE_ERROR: i32 = 2;
