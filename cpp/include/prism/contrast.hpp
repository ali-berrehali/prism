// contrast.hpp — WCAG 2.2 relative luminance and contrast ratio.
//
// A clean-room port of the luminance / ratio math in src/lib/contrast.ts
// (the TypeScript source of truth for the Prism design system) into C++.
// The formulas are identical: sRGB channel linearisation with the 0.03928
// threshold and 2.4 exponent, and the 0.2126 / 0.7152 / 0.0722 weights
// from the WCAG 2.2 definition of relative luminance.
//
// On top of the pure math this header adds the pieces a real consumer
// needs: strict hex-colour parsing (including the 3-digit #rgb form),
// AA / AAA verdicts, and loaders that resolve the design-system data
// files (data/resolved-colors.json and data/contrast-table.json) so the
// ratios can be computed from the real token values instead of literals.
//
// No third-party code: the JSON reading is done by the hand-written
// reader in prism/json.hpp, and the only dependencies are the C++
// standard library and <cmath>.
//
// Copyright (c) 2026 Ali Berrehail. MIT License.

#ifndef PRISM_CONTRAST_HPP
#define PRISM_CONTRAST_HPP

#include <array>
#include <map>
#include <stdexcept>
#include <string>
#include <vector>

namespace prism {

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/// Thrown for anything wrong with a colour string, a data file, or a
/// lookup into the loaded theme data (bad hex, missing token, missing
/// theme, unreadable file). Carries a human-readable message.
class ContrastError : public std::runtime_error {
 public:
  explicit ContrastError(const std::string& message) : std::runtime_error(message) {}
};

// ---------------------------------------------------------------------------
// Constants — the WCAG 2.2 numbers, named so call sites read as prose.
// ---------------------------------------------------------------------------

/// The three themes the design system ships.
extern const std::array<std::string, 3> kThemes;

/// AA threshold for normal text (WCAG 2.2 Success Criterion 1.4.3).
inline constexpr double kAaRatio = 4.5;

/// AA threshold for large text (18pt+ regular, 14pt+ bold).
inline constexpr double kAaLargeRatio = 3.0;

/// AAA threshold for normal text (WCAG 2.2 Success Criterion 1.4.6).
inline constexpr double kAaaRatio = 7.0;

/// Maximum allowed deviation between a computed ratio and the ratio
/// recorded in data/contrast-table.json. The fixture stores ratios to
/// four decimal places, so 0.01 is generous; in practice the two
/// implementations agree to within a few 1e-4.
inline constexpr double kAgreementTolerance = 0.01;

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

/// An sRGB colour as three 8-bit channels.
struct Rgb {
  unsigned char r = 0;
  unsigned char g = 0;
  unsigned char b = 0;

  bool operator==(const Rgb& other) const {
    return r == other.r && g == other.g && b == other.b;
  }
  bool operator!=(const Rgb& other) const { return !(*this == other); }
};

/// Parse a hex colour string into its channels.
///
/// Accepted forms: "#rrggbb", "rrggbb", "#rgb", "rgb". The 3-digit form
/// expands each digit (so "#abc" is "#aabbcc"). Upper- and lower-case
/// hex digits are both accepted, and surrounding whitespace is ignored.
///
/// Throws ContrastError on anything else: wrong length, a non-hex
/// character, a missing value, or extra trailing characters. The error
/// message names the offending input so a caller can report it.
Rgb parseHex(const std::string& input);

/// Format a colour back to canonical lower-case "#rrggbb" form.
/// Useful for echoing a resolved token value in CLI output.
std::string toHex(const Rgb& colour);

// ---------------------------------------------------------------------------
// WCAG 2.2 math
// ---------------------------------------------------------------------------

/// Relative luminance of an sRGB colour, in [0, 1].
///
/// Each channel is linearised first: values at or below 0.03928 are
/// divided by 12.92, larger values use ((v + 0.055) / 1.055) ^ 2.4.
/// The linear channels are then weighted 0.2126 (red), 0.7152 (green),
/// 0.0722 (blue). This matches src/lib/contrast.ts exactly.
double relativeLuminance(const Rgb& colour);

/// Relative luminance of a hex colour string. Parses with parseHex(),
/// so bad input throws ContrastError.
double luminance(const std::string& hex);

/// WCAG contrast ratio between two colours, in [1, 21].
/// (Llighter + 0.05) / (Ldarker + 0.05).
double contrastRatio(const Rgb& fg, const Rgb& bg);

/// WCAG contrast ratio between two hex colour strings.
double contrastRatio(const std::string& fgHex, const std::string& bgHex);

// ---------------------------------------------------------------------------
// Verdicts
// ---------------------------------------------------------------------------

/// The WCAG conformance level a ratio reaches, from weakest to strongest.
/// Fail means below AA for large text as well.
enum class Verdict {
  kFail,    // ratio < 3.0
  kAaLarge, // 3.0 <= ratio < 4.5: AA for large text only
  kAa,      // 4.5 <= ratio < 7.0: AA for normal text
  kAaa      // ratio >= 7.0: AAA for normal text
};

/// Classify a ratio. Boundary values belong to the higher level, so
/// exactly 4.5 is AA and exactly 7.0 is AAA.
Verdict verdictFor(double ratio);

/// Short label for a verdict: "FAIL", "AA large", "AA", "AAA".
const char* verdictName(Verdict verdict);

/// True when the ratio meets AA for normal text (ratio >= 4.5).
bool meetsAa(double ratio);

/// True when the ratio meets AA for large text (ratio >= 3.0).
bool meetsAaLarge(double ratio);

/// True when the ratio meets AAA for normal text (ratio >= 7.0).
bool meetsAaa(double ratio);

// ---------------------------------------------------------------------------
// Theme data
// ---------------------------------------------------------------------------

/// One text-on-fill pair the system stands behind, with the design
/// intent that makes the pairing a real candidate. Mirrors the
/// ContrastPair type in src/lib/contrast.ts; the same 34 pairs are
/// recorded in data/contrast-table.json.
struct ContrastPair {
  std::string fg;      // foreground token, e.g. "color-text-default"
  std::string bg;      // background token, e.g. "color-surface-default"
  std::string intent;  // why this pairing is a real combination
};

/// A pair together with its computed ratio in every theme, in kThemes
/// order (light, dark, sunset).
struct PairResult {
  ContrastPair pair;
  std::array<double, 3> ratios{};
};

/// Per-theme token map: theme id -> (token name -> hex value), as
/// produced by data/resolved-colors.json (74 tokens x 3 themes).
using ThemeColors = std::map<std::string, std::map<std::string, std::string>>;

/// Load data/resolved-colors.json: an object keyed by theme id whose
/// values are objects mapping token names to "#rrggbb" hex strings.
/// Throws ContrastError if the file cannot be read, is not valid JSON,
/// or does not have the expected shape. Every value is validated as a
/// hex colour on load, so a bad token fails fast here instead of
/// halfway through a table computation.
ThemeColors loadResolvedColors(const std::string& path);

/// One pair from data/contrast-table.json, with the ratio the
/// TypeScript implementation recorded for it in each theme.
struct ExpectedPair {
  ContrastPair pair;
  /// Expected ratios in kThemes order, as recorded in the fixture.
  std::array<double, 3> ratios{};
};

/// The full contents of data/contrast-table.json: the 34 pairs with
/// their expected ratios, plus the AA threshold the fixture asserts.
struct ContrastTableFixture {
  std::vector<ExpectedPair> pairs;
  double aaThreshold = kAaRatio;
};

/// Load data/contrast-table.json. Throws ContrastError on an unreadable
/// file, invalid JSON, or an unexpected shape.
ContrastTableFixture loadContrastTable(const std::string& path);

/// Look up one token's hex value in a theme. Throws ContrastError with
/// the theme and token names when either is missing.
std::string resolveToken(const ThemeColors& themes, const std::string& theme,
                         const std::string& token);

/// Compute the ratio for every pair in every theme from the resolved
/// token values. This is the C++ twin of computeContrastTable() in
/// src/lib/contrast.ts; the test suite proves the two agree.
std::vector<PairResult> computeContrastTable(const ThemeColors& themes,
                                             const std::vector<ContrastPair>& pairs);

/// Compare a computed table against the fixture's recorded ratios.
/// Returns the largest absolute deviation across all pairs and themes,
/// and fills `mismatches` with a human-readable line per pair/theme
/// whose deviation exceeds `tolerance` (empty when everything agrees).
/// The cross-language agreement test asserts this maximum stays under
/// kAgreementTolerance.
double maxDeviation(const std::vector<PairResult>& computed,
                    const ContrastTableFixture& expected, double tolerance,
                    std::vector<std::string>* mismatches);

/// Count the pair/theme cells whose ratio is below the AA threshold.
/// A healthy design system reports zero; the CLI `check` command exits
/// non-zero when this is greater than zero.
int countAaFailures(const std::vector<PairResult>& table, double threshold = kAaRatio);

}  // namespace prism

#endif  // PRISM_CONTRAST_HPP
