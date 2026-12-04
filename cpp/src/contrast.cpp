// contrast.cpp — implementation of the WCAG contrast library declared in
// prism/contrast.hpp. The luminance and ratio math is a clean-room port
// of src/lib/contrast.ts; the loaders read the canonical data fixtures
// with the hand-written JSON reader in prism/json.hpp.
//
// Copyright (c) 2026 Ali Berrehail. MIT License.

#include "prism/contrast.hpp"

#include <cctype>
#include <cmath>
#include <iomanip>
#include <sstream>

#include "prism/json.hpp"

namespace prism {

const std::array<std::string, 3> kThemes = {"light", "dark", "sunset"};

namespace {

// Trim leading and trailing ASCII whitespace (space, tab, newline,
// carriage return) from a copy of the input.
std::string trim(const std::string& input) {
  std::size_t first = 0;
  while (first < input.size() &&
         std::isspace(static_cast<unsigned char>(input[first])) != 0) {
    ++first;
  }
  std::size_t last = input.size();
  while (last > first &&
         std::isspace(static_cast<unsigned char>(input[last - 1])) != 0) {
    --last;
  }
  return input.substr(first, last - first);
}

// Value of one hex digit, or -1 when the character is not a hex digit.
int hexDigitValue(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

// Parse exactly two hex digits starting at `offset` into one channel.
// Throws ContrastError naming the input when a digit is invalid.
unsigned char parseChannel(const std::string& digits, std::size_t offset,
                           const std::string& original) {
  const int high = hexDigitValue(digits[offset]);
  const int low = hexDigitValue(digits[offset + 1]);
  if (high < 0 || low < 0) {
    throw ContrastError("Invalid hex colour '" + original +
                        "': expected only hex digits (0-9, a-f, A-F)");
  }
  return static_cast<unsigned char>(high * 16 + low);
}

// Linearise one sRGB channel value in [0, 1], per WCAG 2.2:
// values at or below 0.03928 scale linearly, larger values follow the
// 2.4 power curve. Identical to the `channel` helper in
// src/lib/contrast.ts.
double linearise(double srgb) {
  return srgb <= 0.03928 ? srgb / 12.92 : std::pow((srgb + 0.055) / 1.055, 2.4);
}

// Format a ratio the way the fixture does: up to 4 decimal places,
// trailing zeros removed ("17.8525", "16.296", "21").
std::string formatRatio(double ratio) {
  std::ostringstream out;
  out << std::fixed << std::setprecision(4) << ratio;
  std::string text = out.str();
  while (!text.empty() && text.back() == '0') text.pop_back();
  if (!text.empty() && text.back() == '.') text.pop_back();
  return text;
}

}  // namespace

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

Rgb parseHex(const std::string& input) {
  const std::string trimmed = trim(input);
  std::string digits = trimmed;
  if (!digits.empty() && digits.front() == '#') digits.erase(digits.begin());

  if (digits.empty()) {
    throw ContrastError("Invalid hex colour '" + input + "': empty value");
  }
  if (digits.size() != 3 && digits.size() != 6) {
    throw ContrastError("Invalid hex colour '" + input +
                        "': expected 3 or 6 hex digits after '#', got " +
                        std::to_string(digits.size()));
  }

  Rgb colour;
  if (digits.size() == 3) {
    // #rgb expands each digit: "#abc" is "#aabbcc".
    for (std::size_t i = 0; i < 3; ++i) {
      const int value = hexDigitValue(digits[i]);
      if (value < 0) {
        throw ContrastError("Invalid hex colour '" + input +
                            "': expected only hex digits (0-9, a-f, A-F)");
      }
      const auto channel = static_cast<unsigned char>(value * 17);
      if (i == 0) {
        colour.r = channel;
      } else if (i == 1) {
        colour.g = channel;
      } else {
        colour.b = channel;
      }
    }
    return colour;
  }

  colour.r = parseChannel(digits, 0, input);
  colour.g = parseChannel(digits, 2, input);
  colour.b = parseChannel(digits, 4, input);
  return colour;
}

std::string toHex(const Rgb& colour) {
  const char* digits = "0123456789abcdef";
  std::string out = "#";
  const unsigned char channels[3] = {colour.r, colour.g, colour.b};
  for (const unsigned char channel : channels) {
    out += digits[channel >> 4];
    out += digits[channel & 0x0F];
  }
  return out;
}

// ---------------------------------------------------------------------------
// WCAG 2.2 math
// ---------------------------------------------------------------------------

double relativeLuminance(const Rgb& colour) {
  const double r = linearise(static_cast<double>(colour.r) / 255.0);
  const double g = linearise(static_cast<double>(colour.g) / 255.0);
  const double b = linearise(static_cast<double>(colour.b) / 255.0);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

double luminance(const std::string& hex) { return relativeLuminance(parseHex(hex)); }

double contrastRatio(const Rgb& fg, const Rgb& bg) {
  const double lighter = std::max(relativeLuminance(fg), relativeLuminance(bg));
  const double darker = std::min(relativeLuminance(fg), relativeLuminance(bg));
  return (lighter + 0.05) / (darker + 0.05);
}

double contrastRatio(const std::string& fgHex, const std::string& bgHex) {
  return contrastRatio(parseHex(fgHex), parseHex(bgHex));
}

// ---------------------------------------------------------------------------
// Verdicts
// ---------------------------------------------------------------------------

Verdict verdictFor(double ratio) {
  if (ratio >= kAaaRatio) return Verdict::kAaa;
  if (ratio >= kAaRatio) return Verdict::kAa;
  if (ratio >= kAaLargeRatio) return Verdict::kAaLarge;
  return Verdict::kFail;
}

const char* verdictName(Verdict verdict) {
  switch (verdict) {
    case Verdict::kAaa: return "AAA";
    case Verdict::kAa: return "AA";
    case Verdict::kAaLarge: return "AA large";
    case Verdict::kFail: return "FAIL";
  }
  return "FAIL";  // unreachable; keeps -Wall -Wextra quiet
}

bool meetsAa(double ratio) { return ratio >= kAaRatio; }

bool meetsAaLarge(double ratio) { return ratio >= kAaLargeRatio; }

bool meetsAaa(double ratio) { return ratio >= kAaaRatio; }

// ---------------------------------------------------------------------------
// Theme data
// ---------------------------------------------------------------------------

ThemeColors loadResolvedColors(const std::string& path) {
  json::Value root;
  try {
    root = json::parseFile(path);
  } catch (const json::JsonError& error) {
    throw ContrastError(std::string("Cannot load resolved colours from '") + path +
                        "': " + error.what());
  }
  if (!root.isObject()) {
    throw ContrastError("Resolved colours file '" + path +
                        "' must contain a JSON object keyed by theme");
  }

  ThemeColors themes;
  for (const auto& themeEntry : root.asObject()) {
    const std::string& theme = themeEntry.first;
    const json::Value& tokens = themeEntry.second;
    if (!tokens.isObject()) {
      throw ContrastError("Theme '" + theme + "' in '" + path +
                          "' must be an object of token -> hex colour");
    }
    std::map<std::string, std::string> resolved;
    for (const auto& tokenEntry : tokens.asObject()) {
      const std::string& token = tokenEntry.first;
      const json::Value& value = tokenEntry.second;
      if (!value.isString()) {
        throw ContrastError("Token '" + token + "' in theme '" + theme + "' in '" +
                            path + "' must be a hex colour string");
      }
      // Validate the colour now, while the token name is at hand.
      try {
        parseHex(value.asString());
      } catch (const ContrastError& error) {
        throw ContrastError("Token '" + token + "' in theme '" + theme + "' in '" +
                            path + "': " + error.what());
      }
      resolved[token] = value.asString();
    }
    themes[theme] = std::move(resolved);
  }
  if (themes.empty()) {
    throw ContrastError("Resolved colours file '" + path + "' contains no themes");
  }
  return themes;
}

ContrastTableFixture loadContrastTable(const std::string& path) {
  json::Value root;
  try {
    root = json::parseFile(path);
  } catch (const json::JsonError& error) {
    throw ContrastError(std::string("Cannot load contrast table from '") + path +
                        "': " + error.what());
  }
  if (!root.isObject()) {
    throw ContrastError("Contrast table file '" + path +
                        "' must contain a JSON object");
  }

  ContrastTableFixture fixture;
  const json::Value* threshold = root.find("aaThreshold");
  if (threshold != nullptr) {
    if (!threshold->isNumber()) {
      throw ContrastError("Field 'aaThreshold' in '" + path + "' must be a number");
    }
    fixture.aaThreshold = threshold->asNumber();
  }

  const json::Value* pairs = root.find("pairs");
  if (pairs == nullptr) {
    throw ContrastError("Contrast table file '" + path + "' has no 'pairs' array");
  }
  if (!pairs->isArray()) {
    throw ContrastError("Field 'pairs' in '" + path + "' must be an array");
  }

  for (const json::Value& entry : pairs->asArray()) {
    if (!entry.isObject()) {
      throw ContrastError("Each entry in 'pairs' in '" + path +
                          "' must be an object");
    }
    const json::Value* fg = entry.find("fg");
    const json::Value* bg = entry.find("bg");
    const json::Value* ratios = entry.find("ratios");
    if (fg == nullptr || !fg->isString() || bg == nullptr || !bg->isString() ||
        ratios == nullptr || !ratios->isObject()) {
      throw ContrastError(
          "Each pair in '" + path +
          "' needs string fields 'fg' and 'bg' and an object field 'ratios'");
    }
    ExpectedPair expected;
    expected.pair.fg = fg->asString();
    expected.pair.bg = bg->asString();
    const json::Value* intent = entry.find("intent");
    if (intent != nullptr) {
      if (!intent->isString()) {
        throw ContrastError("Field 'intent' in '" + path + "' must be a string");
      }
      expected.pair.intent = intent->asString();
    }
    for (std::size_t i = 0; i < kThemes.size(); ++i) {
      const json::Value* ratio = ratios->find(kThemes[i]);
      if (ratio == nullptr || !ratio->isNumber()) {
        throw ContrastError("Pair '" + expected.pair.fg + "' on '" +
                            expected.pair.bg + "' in '" + path + "' is missing a numeric ratio for theme '" +
                            kThemes[i] + "'");
      }
      expected.ratios[i] = ratio->asNumber();
    }
    fixture.pairs.push_back(std::move(expected));
  }
  if (fixture.pairs.empty()) {
    throw ContrastError("Contrast table file '" + path + "' contains no pairs");
  }
  return fixture;
}

std::string resolveToken(const ThemeColors& themes, const std::string& theme,
                         const std::string& token) {
  const auto themeIt = themes.find(theme);
  if (themeIt == themes.end()) {
    throw ContrastError("Unknown theme '" + theme + "'");
  }
  const auto tokenIt = themeIt->second.find(token);
  if (tokenIt == themeIt->second.end()) {
    throw ContrastError("Unknown token '" + token + "' in theme '" + theme + "'");
  }
  return tokenIt->second;
}

std::vector<PairResult> computeContrastTable(const ThemeColors& themes,
                                             const std::vector<ContrastPair>& pairs) {
  std::vector<PairResult> table;
  table.reserve(pairs.size());
  for (const ContrastPair& pair : pairs) {
    PairResult result;
    result.pair = pair;
    for (std::size_t i = 0; i < kThemes.size(); ++i) {
      const std::string fg = resolveToken(themes, kThemes[i], pair.fg);
      const std::string bg = resolveToken(themes, kThemes[i], pair.bg);
      result.ratios[i] = contrastRatio(fg, bg);
    }
    table.push_back(std::move(result));
  }
  return table;
}

double maxDeviation(const std::vector<PairResult>& computed,
                    const ContrastTableFixture& expected, double tolerance,
                    std::vector<std::string>* mismatches) {
  double worst = 0.0;
  if (computed.size() != expected.pairs.size()) {
    throw ContrastError("Computed table has " + std::to_string(computed.size()) +
                        " pairs but the fixture has " +
                        std::to_string(expected.pairs.size()));
  }
  for (std::size_t p = 0; p < computed.size(); ++p) {
    for (std::size_t t = 0; t < kThemes.size(); ++t) {
      const double deviation =
          std::fabs(computed[p].ratios[t] - expected.pairs[p].ratios[t]);
      if (deviation > worst) worst = deviation;
      if (deviation > tolerance && mismatches != nullptr) {
        std::ostringstream line;
        line << computed[p].pair.fg << " on " << computed[p].pair.bg << " (" << kThemes[t]
             << "): computed " << formatRatio(computed[p].ratios[t]) << ", expected "
             << formatRatio(expected.pairs[p].ratios[t]) << ", deviation " << deviation;
        mismatches->push_back(line.str());
      }
    }
  }
  return worst;
}

int countAaFailures(const std::vector<PairResult>& table, double threshold) {
  int failures = 0;
  for (const PairResult& row : table) {
    for (const double ratio : row.ratios) {
      if (ratio < threshold) ++failures;
    }
  }
  return failures;
}

}  // namespace prism
