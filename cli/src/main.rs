//! prism-tokens — the Prism design-system token validator.
//!
//! Validates the real DTCG token sources, measures token adoption
//! over the source tree, and checks the published WCAG contrast
//! table against the resolved colours. See `cli/README.md` for the
//! commands, and `prism-tokens --help` for the flags.

use prism_tokens::cli::{parse_args, run, usage_error, Command};
use std::env;
use std::process::ExitCode;

fn main() -> ExitCode {
    let argv: Vec<String> = env::args().skip(1).collect();
    match parse_args(&argv) {
        Ok(args) => {
            if args.command == Command::Help {
                // Help is handled by run(); this branch only keeps
                // the intent explicit at the entry point.
            }
            run(&args)
        }
        Err(message) => usage_error(&message),
    }
}
