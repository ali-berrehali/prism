//! Output formats: human-readable text, JSON, and CSV.
//!
//! All machine-readable output is built on `serde_json::Value`,
//! which guarantees correct string escaping. Human output is plain
//! text with fixed-width columns — no colour codes, so it stays
//! readable when piped to a file or CI log.
//!
//! The JSON shape is stable across commands:
//!
//! ```json
//! {
//!   "command": "validate",
//!   "ok": true,
//!   "summary": { "tokens_checked": 109, "issues": 0 },
//!   "issues": []
//! }
//! ```

use serde_json::{json, Value};

/// Render a `serde_json::Value` as pretty-printed JSON with a
/// trailing newline.
pub fn to_json(value: &Value) -> String {
    let mut text = serde_json::to_string_pretty(value).unwrap_or_else(|_| "{}".to_string());
    text.push('\n');
    text
}

/// Escape one CSV field: quote it when it contains a comma, a quote,
/// or a newline, doubling embedded quotes.
pub fn csv_field(field: &str) -> String {
    if field.contains(',') || field.contains('"') || field.contains('\n') || field.contains('\r') {
        format!("\"{}\"", field.replace('"', "\"\""))
    } else {
        field.to_string()
    }
}

/// Join CSV fields into one line.
pub fn csv_line(fields: &[&str]) -> String {
    fields
        .iter()
        .map(|field| csv_field(field))
        .collect::<Vec<String>>()
        .join(",")
}

/// A small table printer for human output: left-aligned columns
/// padded to the widest cell, with a blank line after the table.
#[derive(Debug, Default)]
pub struct Table {
    rows: Vec<Vec<String>>,
}

impl Table {
    pub fn new() -> Table {
        Table { rows: Vec::new() }
    }

    pub fn header(&mut self, cells: &[&str]) -> &mut Table {
        self.rows.push(cells.iter().map(|cell| cell.to_string()).collect());
        self
    }

    pub fn row(&mut self, cells: &[String]) -> &mut Table {
        self.rows.push(cells.to_vec());
        self
    }

    pub fn render(&self) -> String {
        if self.rows.is_empty() {
            return String::new();
        }
        let columns = self.rows.iter().map(Vec::len).max().unwrap_or(0);
        let mut widths = vec![0usize; columns];
        for row in &self.rows {
            for (index, cell) in row.iter().enumerate() {
                widths[index] = widths[index].max(cell.chars().count());
            }
        }
        let mut out = String::new();
        for (row_index, row) in self.rows.iter().enumerate() {
            for (index, cell) in row.iter().enumerate() {
                let padding = widths[index] + 2;
                out.push_str(&format!("{cell:<padding$}", padding = padding));
            }
            out.push('\n');
            if row_index == 0 {
                for width in &widths {
                    out.push_str(&"-".repeat(*width));
                    out.push_str("  ");
                }
                out.push('\n');
            }
        }
        out
    }
}

/// Format a ratio with four decimal places, as the contrast table
/// prints it.
pub fn format_ratio(ratio: f64) -> String {
    format!("{ratio:.4}")
}

/// Format a whole-number percent with a trailing `%`.
pub fn format_percent(percent: usize) -> String {
    format!("{percent}%")
}

/// Build the JSON value for one validation issue.
pub fn issue_json(
    view: &str,
    path: &str,
    source: &str,
    code: &str,
    message: &str,
) -> Value {
    json!({
        "view": view,
        "path": path,
        "source": source,
        "code": code,
        "message": message,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_field_quotes_only_when_needed() {
        assert_eq!(csv_field("plain"), "plain");
        assert_eq!(csv_field("with,comma"), "\"with,comma\"");
        assert_eq!(csv_field("with\"quote"), "\"with\"\"quote\"");
        assert_eq!(csv_field("with\nnewline"), "\"with\nnewline\"");
        assert_eq!(csv_field(""), "");
    }

    #[test]
    fn csv_line_joins_and_quotes() {
        assert_eq!(
            csv_line(&["token adoption", "color.surface.default", "used"]),
            "token adoption,color.surface.default,used"
        );
        assert_eq!(
            csv_line(&["a", "b,c", "d"]),
            "a,\"b,c\",d"
        );
    }

    #[test]
    fn table_renders_aligned_columns() {
        let mut table = Table::new();
        table.header(&["token", "used"]);
        table.row(&["color.surface.default".to_string(), "yes".to_string()]);
        table.row(&["color.text.muted".to_string(), "no".to_string()]);
        let rendered = table.render();
        assert!(rendered.contains("token"));
        assert!(rendered.contains("color.surface.default"));
        assert!(rendered.contains("---"));
        // The second column starts at the same offset on every row.
        let lines: Vec<&str> = rendered.lines().collect();
        let used_offset = lines[0].find("used").unwrap();
        assert_eq!(lines[2].find("yes").unwrap(), used_offset);
        assert_eq!(lines[3].find("no").unwrap(), used_offset);
    }

    #[test]
    fn table_of_no_rows_is_empty() {
        assert_eq!(Table::new().render(), "");
    }

    #[test]
    fn json_output_is_pretty_and_newline_terminated() {
        let value = json!({"command": "validate", "ok": true});
        let text = to_json(&value);
        assert!(text.ends_with('\n'));
        assert!(text.contains("\"command\": \"validate\""));
        // It parses back to the same value.
        let parsed: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(parsed, value);
    }

    #[test]
    fn ratio_and_percent_formatting() {
        assert_eq!(format_ratio(17.8525), "17.8525");
        assert_eq!(format_ratio(4.5), "4.5000");
        assert_eq!(format_percent(85), "85%");
    }
}
