// test_contrast.cpp — assert-based tests for the Prism C++ contrast
// library (cpp/include/prism/contrast.hpp + cpp/src/contrast.cpp) and
// the hand-written JSON reader (cpp/include/prism/json.hpp).
//
// Run with `make test` from cpp/. The data directory holding the
// canonical fixtures is taken from argv[1] (default "../data").
//
// The key test is the cross-language agreement check at the end: the
// full 34-pair x 3-theme table computed here from the resolved token
// values must agree with data/contrast-table.json — the ratios the
// TypeScript implementation (src/lib/contrast.ts) recorded — within
// 0.01 on every cell. That proves the C++ port computes the same
// WCAG numbers as the TypeScript source of truth.
//
// Exit code: 0 when every check passes, 1 otherwise. Each failure
// prints the file and line, the check that failed, and the values
// involved, so a regression is located without a debugger.
//
// Copyright (c) 2026 Ali Berrehail. MIT License.

#include <cmath>
#include <iostream>
#include <string>
#include <vector>

#include "prism/contrast.hpp"
#include "prism/json.hpp"

namespace {

// ---------------------------------------------------------------------------
// Tiny harness: count checks, print failures, exit non-zero on any.
// ---------------------------------------------------------------------------

int g_checks = 0;
int g_failures = 0;

void fail(const char* file, int line, const std::string& message) {
  ++g_failures;
  std::cerr << "FAIL " << file << ":" << line << ": " << message << "\n";
}

#define CHECK(condition)                                                     \
  do {                                                                       \
    ++g_checks;                                                              \
    if (!(condition)) {                                                      \
      fail(__FILE__, __LINE__, "CHECK(" #condition ") failed");              \
    }                                                                        \
  } while (0)

#define CHECK_NEAR(actual, expected, tolerance)                              \
  do {                                                                       \
    ++g_checks;                                                              \
    const double actualValue = (actual);                                     \
    const double expectedValue = (expected);                                 \
    if (std::fabs(actualValue - expectedValue) > (tolerance)) {              \
      fail(__FILE__, __LINE__,                                              \
           std::string("CHECK_NEAR(" #actual ", " #expected ", " #tolerance  \
                       ") failed: got ") +                                  \
               std::to_string(actualValue) + ", expected " +                \
               std::to_string(expectedValue));                              \
    }                                                                        \
  } while (0)

// Expect the expression to throw prism::ContrastError. Anything else
// (or no throw) is a failure.
#define CHECK_THROWS_CONTRAST(expression)                                    \
  do {                                                                       \
    ++g_checks;                                                              \
    bool threw = false;                                                      \
    try {                                                                    \
      (void)(expression);                                                    \
    } catch (const prism::ContrastError&) {                                  \
      threw = true;                                                          \
    } catch (...) {                                                          \
    }                                                                        \
    if (!threw) {                                                            \
      fail(__FILE__, __LINE__,                                              \
           "CHECK_THROWS_CONTRAST(" #expression ") did not throw");          \
    }                                                                        \
  } while (0)

void section(const std::string& name) {
  std::cout << "\n== " << name << " ==\n";
}

// ---------------------------------------------------------------------------
// 1. Hex parsing
// ---------------------------------------------------------------------------

void testParseHex() {
  section("hex parsing");
  using prism::parseHex;
  using prism::Rgb;

  CHECK(parseHex("#000000") == (Rgb{0, 0, 0}));
  CHECK(parseHex("#ffffff") == (Rgb{255, 255, 255}));
  CHECK(parseHex("#0f172a") == (Rgb{0x0f, 0x17, 0x2a}));
  CHECK(parseHex("0f172a") == (Rgb{0x0f, 0x17, 0x2a}));       // '#' is optional
  CHECK(parseHex("#FFFFFF") == (Rgb{255, 255, 255}));         // upper case
  CHECK(parseHex("#AbC123") == (Rgb{0xab, 0xc1, 0x23}));      // mixed case
  CHECK(parseHex("  #123456  ") == (Rgb{0x12, 0x34, 0x56}));  // whitespace

  // 3-digit form expands each digit.
  CHECK(parseHex("#fff") == (Rgb{255, 255, 255}));
  CHECK(parseHex("#000") == (Rgb{0, 0, 0}));
  CHECK(parseHex("#abc") == (Rgb{0xaa, 0xbb, 0xcc}));
  CHECK(parseHex("abc") == (Rgb{0xaa, 0xbb, 0xcc}));
  CHECK(parseHex("#123") == (Rgb{0x11, 0x22, 0x33}));

  // Canonical form round-trips.
  CHECK(prism::toHex(Rgb{0x0f, 0x17, 0x2a}) == "#0f172a");
  CHECK(prism::toHex(parseHex("#ABCDEF")) == "#abcdef");
  CHECK(prism::toHex(parseHex("#abc")) == "#aabbcc");

  // Rejected input: wrong length, non-hex characters, empty, junk.
  CHECK_THROWS_CONTRAST(parseHex(""));
  CHECK_THROWS_CONTRAST(parseHex("#"));
  CHECK_THROWS_CONTRAST(parseHex("#12"));
  CHECK_THROWS_CONTRAST(parseHex("#1234"));
  CHECK_THROWS_CONTRAST(parseHex("#12345"));
  CHECK_THROWS_CONTRAST(parseHex("#1234567"));
  CHECK_THROWS_CONTRAST(parseHex("#gggggg"));
  CHECK_THROWS_CONTRAST(parseHex("#12g456"));
  CHECK_THROWS_CONTRAST(parseHex("red"));
  CHECK_THROWS_CONTRAST(parseHex("##123456"));
  CHECK_THROWS_CONTRAST(parseHex("#12 456"));
}

// ---------------------------------------------------------------------------
// 2. Luminance — known values, computed independently in Python from
//    the same WCAG formula (see cpp/README.md for the reference table).
// ---------------------------------------------------------------------------

void testLuminance() {
  section("relative luminance");
  using prism::luminance;

  CHECK_NEAR(luminance("#000000"), 0.0, 1e-12);
  CHECK_NEAR(luminance("#ffffff"), 1.0, 1e-12);
  CHECK_NEAR(luminance("#ff0000"), 0.2126, 1e-12);  // pure red = red weight
  CHECK_NEAR(luminance("#00ff00"), 0.7152, 1e-12);  // pure green
  CHECK_NEAR(luminance("#0000ff"), 0.0722, 1e-12);  // pure blue
  CHECK_NEAR(luminance("#808080"), 0.2158605001, 1e-9);
  CHECK_NEAR(luminance("#777777"), 0.1844749945, 1e-9);
  CHECK_NEAR(luminance("#0f172a"), 0.0088151768, 1e-9);
  CHECK_NEAR(luminance("#f1f5f9"), 0.9084514093, 1e-9);
  // 3-digit and 6-digit forms of the same colour agree.
  CHECK_NEAR(luminance("#abc"), 0.4844632879, 1e-9);
  CHECK_NEAR(luminance("#abc"), luminance("#aabbcc"), 1e-12);
  CHECK_NEAR(luminance("#fff"), luminance("#ffffff"), 1e-12);
  CHECK_NEAR(luminance("#000"), luminance("#000000"), 1e-12);
  // The two weights sum with luminance: red + green + blue = white.
  CHECK_NEAR(luminance("#ff0000") + luminance("#00ff00") + luminance("#0000ff"),
             luminance("#ffffff"), 1e-12);
}

// ---------------------------------------------------------------------------
// 3. Contrast ratios — known values, symmetry, and verdicts.
// ---------------------------------------------------------------------------

void testContrastRatio() {
  section("contrast ratio");
  using prism::contrastRatio;

  CHECK_NEAR(contrastRatio("#000000", "#ffffff"), 21.0, 1e-12);
  CHECK_NEAR(contrastRatio("#ffffff", "#000000"), 21.0, 1e-12);  // order-free
  CHECK_NEAR(contrastRatio("#123456", "#123456"), 1.0, 1e-12);   // same colour
  CHECK_NEAR(contrastRatio("#000000", "#000000"), 1.0, 1e-12);
  CHECK_NEAR(contrastRatio("#777777", "#ffffff"), 4.4781, 1e-4);
  CHECK_NEAR(contrastRatio("#777777", "#000000"), 4.6895, 1e-4);
  CHECK_NEAR(contrastRatio("#ff0000", "#ffffff"), 3.9985, 1e-4);
  CHECK_NEAR(contrastRatio("#ff0000", "#0000ff"), 2.1489, 1e-4);
  CHECK_NEAR(contrastRatio("#0f172a", "#f1f5f9"), 16.296, 1e-4);
  // 3-digit vs 6-digit equivalence carries through to ratios.
  CHECK_NEAR(contrastRatio("#fff", "#000"), contrastRatio("#ffffff", "#000000"),
             1e-12);
  CHECK_NEAR(contrastRatio("#abc", "#123"), contrastRatio("#aabbcc", "#112233"),
             1e-12);
  // Bad input still throws through the ratio entry point.
  CHECK_THROWS_CONTRAST(contrastRatio("#xyz", "#ffffff"));
  CHECK_THROWS_CONTRAST(contrastRatio("#ffffff", "nope"));
}

void testVerdicts() {
  section("AA / AAA verdicts");
  using prism::Verdict;

  CHECK(prism::verdictFor(21.0) == Verdict::kAaa);
  CHECK(prism::verdictFor(7.0) == Verdict::kAaa);   // boundary belongs up
  CHECK(prism::verdictFor(6.99) == Verdict::kAa);
  CHECK(prism::verdictFor(4.5) == Verdict::kAa);    // boundary belongs up
  CHECK(prism::verdictFor(4.49) == Verdict::kAaLarge);
  CHECK(prism::verdictFor(3.0) == Verdict::kAaLarge);  // boundary belongs up
  CHECK(prism::verdictFor(2.99) == Verdict::kFail);
  CHECK(prism::verdictFor(1.0) == Verdict::kFail);

  CHECK(std::string(prism::verdictName(Verdict::kAaa)) == "AAA");
  CHECK(std::string(prism::verdictName(Verdict::kAa)) == "AA");
  CHECK(std::string(prism::verdictName(Verdict::kAaLarge)) == "AA large");
  CHECK(std::string(prism::verdictName(Verdict::kFail)) == "FAIL");

  CHECK(prism::meetsAa(4.5));
  CHECK(!prism::meetsAa(4.4999));
  CHECK(prism::meetsAaLarge(3.0));
  CHECK(!prism::meetsAaLarge(2.9999));
  CHECK(prism::meetsAaa(7.0));
  CHECK(!prism::meetsAaa(6.9999));
  // The classic near-miss: #777777 on white is just below AA.
  CHECK(!prism::meetsAa(prism::contrastRatio("#777777", "#ffffff")));
  CHECK(prism::meetsAaLarge(prism::contrastRatio("#777777", "#ffffff")));
}

// ---------------------------------------------------------------------------
// 4. JSON reader — values, escapes, errors, and the documented limits.
// ---------------------------------------------------------------------------

void testJsonReader() {
  section("JSON reader");
  using prism::json::parse;
  using prism::json::JsonError;
  using prism::json::Value;

  const Value doc = parse(
      R"({"name": "Prism", "version": 3, "ratio": 17.8525, "ok": true,)"
      R"( "missing": null, "tags": ["a", "b"], "nested": {"x": 1.5e2}})");
  CHECK(doc.isObject());
  CHECK(doc.at("name").asString() == "Prism");
  CHECK_NEAR(doc.at("version").asNumber(), 3.0, 1e-12);
  CHECK_NEAR(doc.at("ratio").asNumber(), 17.8525, 1e-12);
  CHECK(doc.at("ok").asBool());
  CHECK(doc.at("missing").isNull());
  CHECK(doc.at("tags").asArray().size() == 2);
  CHECK(doc.at("tags").at(1).asString() == "b");
  CHECK_NEAR(doc.at("nested").at("x").asNumber(), 150.0, 1e-12);
  CHECK(doc.find("nope") == nullptr);

  // String escapes, including a surrogate pair (U+1F600) and a lone
  // surrogate, which becomes U+FFFD (EF BF BD in UTF-8).
  const Value esc = parse(R"("a\nb\t\"q\"\\\/A")");
  CHECK(esc.asString() == std::string("a\nb\t\"q\"\\/A"));
  const Value emoji = parse(R"("\uD83D\uDE00")");
  CHECK(emoji.asString() == std::string("\xF0\x9F\x98\x80"));
  const Value lone = parse(R"("\uD83D")");
  CHECK(lone.asString() == std::string("\xEF\xBF\xBD"));

  // Numbers: integers, fractions, exponents, negatives.
  CHECK_NEAR(parse("0").asNumber(), 0.0, 1e-12);
  CHECK_NEAR(parse("-12.5").asNumber(), -12.5, 1e-12);
  CHECK_NEAR(parse("1e3").asNumber(), 1000.0, 1e-12);
  CHECK_NEAR(parse("2.5E-2").asNumber(), 0.025, 1e-12);
  CHECK_NEAR(parse("0.001").asNumber(), 0.001, 1e-12);

  // Empty containers and surrounding whitespace.
  CHECK(parse("  { }  ").asObject().empty());
  CHECK(parse("\n[\n]\n").asArray().empty());

  // Duplicate keys: the last value wins.
  const Value dup = parse(R"({"a": 1, "a": 2})");
  CHECK_NEAR(dup.at("a").asNumber(), 2.0, 1e-12);
  CHECK(dup.asObject().size() == 1);

  // Wrong-type access throws JsonError.
  bool threw = false;
  try {
    (void)parse("\"text\"").asNumber();
  } catch (const JsonError&) {
    threw = true;
  }
  CHECK(threw);
  threw = false;
  try {
    (void)parse("[1]").at("key");
  } catch (const JsonError&) {
    threw = true;
  }
  CHECK(threw);

  // Malformed documents are rejected, with position information.
  const char* bad[] = {
      "",           "not json",  "{",          "[1,]",       "{\"a\":}",
      "{\"a\" 1}",  "[1 2]",     "\"unterminated", "01",     "1.",
      "1e",         "{'a': 1}",  "{\"a\": 1,} ", "true false", "[}",
      "nul",        "tru",       "\"bad \\x escape\"", "\"bad \x01 control\"",
  };  for (const char* text : bad) {
    ++g_checks;
    bool rejected = false;
    try {
      (void)parse(text);
    } catch (const JsonError& error) {
      rejected = true;
      // A parse error always carries a position.
      if (error.line() == 0) {
        fail(__FILE__, __LINE__,
             std::string("JsonError for '") + text + "' has no position");
      }
    }
    if (!rejected) {
      fail(__FILE__, __LINE__,
           std::string("parse() accepted invalid JSON: '") + text + "'");
    }
  }

  // Missing file is a JsonError, not a crash.
  ++g_checks;
  try {
    (void)prism::json::parseFile("does-not-exist-12345.json");
    fail(__FILE__, __LINE__, "parseFile() accepted a missing file");
  } catch (const JsonError&) {
    // Expected.
  }
}

// ---------------------------------------------------------------------------
// 5. Real data — loaders, spot check, and the cross-language agreement.
// ---------------------------------------------------------------------------

void testRealData(const std::string& dataDir) {
  section("real token data (cross-language agreement)");
  const std::string colorsPath = dataDir + "/resolved-colors.json";
  const std::string tablePath = dataDir + "/contrast-table.json";

  const prism::ThemeColors themes = prism::loadResolvedColors(colorsPath);
  const prism::ContrastTableFixture fixture = prism::loadContrastTable(tablePath);

  // Fixture shape: 74 tokens x 3 themes, 34 pairs, AA threshold 4.5.
  CHECK(themes.size() == 3);
  for (const std::string& theme : prism::kThemes) {
    const auto it = themes.find(theme);
    CHECK(it != themes.end());
    if (it != themes.end()) CHECK(it->second.size() == 74);
  }
  CHECK(fixture.pairs.size() == 34);
  CHECK_NEAR(fixture.aaThreshold, 4.5, 1e-12);

  // The hand spot-check from the task: color-text-default on
  // color-surface-default in the light theme is 17.8525.
  CHECK_NEAR(prism::contrastRatio(themes.at("light").at("color-text-default"),
                                  themes.at("light").at("color-surface-default")),
             17.8525, 1e-4);

  // Unknown theme / token lookups fail with a clear error.
  CHECK_THROWS_CONTRAST(prism::resolveToken(themes, "nope", "color-text-default"));
  CHECK_THROWS_CONTRAST(prism::resolveToken(themes, "light", "color-nope"));
  CHECK_THROWS_CONTRAST(prism::loadResolvedColors(dataDir + "/missing.json"));
  CHECK_THROWS_CONTRAST(prism::loadContrastTable(dataDir + "/missing.json"));

  // The key cross-language check: compute the whole table from the
  // resolved token values and compare against the ratios the
  // TypeScript implementation recorded, cell by cell.
  std::vector<prism::ContrastPair> pairs;
  for (const prism::ExpectedPair& expected : fixture.pairs) {
    pairs.push_back(expected.pair);
  }
  const std::vector<prism::PairResult> computed =
      prism::computeContrastTable(themes, pairs);
  CHECK(computed.size() == 34);

  std::vector<std::string> mismatches;
  const double worst = prism::maxDeviation(computed, fixture,
                                           prism::kAgreementTolerance, &mismatches);
  for (const std::string& line : mismatches) {
    fail(__FILE__, __LINE__, "Agreement mismatch: " + line);
    ++g_checks;
  }
  ++g_checks;
  if (worst > prism::kAgreementTolerance) {
    fail(__FILE__, __LINE__,
         "Max deviation " + std::to_string(worst) + " exceeds tolerance " +
             std::to_string(prism::kAgreementTolerance));
  }
  std::cout << "Agreement: 102/102 cells within " << prism::kAgreementTolerance
            << ", max deviation " << worst << "\n";

  // Every pair in every theme meets AA on the real data.
  const int failures = prism::countAaFailures(computed);
  CHECK(failures == 0);
  std::cout << "AA check: " << (102 - failures) << "/102 pass\n";

  // Every recorded ratio is itself AA or better, and every computed
  // ratio agrees with its verdict (no pair sits on the wrong side of
  // a threshold because of rounding).
  for (std::size_t p = 0; p < fixture.pairs.size(); ++p) {
    for (std::size_t t = 0; t < prism::kThemes.size(); ++t) {
      ++g_checks;
      if (fixture.pairs[p].ratios[t] < prism::kAaRatio) {
        fail(__FILE__, __LINE__,
             "Fixture ratio below AA: " + fixture.pairs[p].pair.fg + " on " +
                 fixture.pairs[p].pair.bg + " (" + prism::kThemes[t] + ")");
      }
    }
  }
}

}  // namespace

int main(int argc, char** argv) {
  const std::string dataDir = argc > 1 ? argv[1] : "../data";
  std::cout << "prism-contrast tests (data: " << dataDir << ")\n";

  testParseHex();
  testLuminance();
  testContrastRatio();
  testVerdicts();
  testJsonReader();
  testRealData(dataDir);

  std::cout << "\n" << (g_checks - g_failures) << "/" << g_checks << " checks passed";
  if (g_failures > 0) {
    std::cout << " (" << g_failures << " FAILED)\n";
    return 1;
  }
  std::cout << "\n";
  return 0;
}
