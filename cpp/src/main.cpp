// main.cpp — prism-contrast, the command-line front end of the Prism
// WCAG contrast library.
//
//   prism-contrast table [--format json|csv] [--theme light|dark|sunset|all]
//       Print the computed contrast table for the 34 semantic pairs in
//       every theme (or one theme). Default format is a readable text
//       table; json and csv are machine-readable.
//
//   prism-contrast check [--theme light|dark|sunset|all]
//       Exit 0 when every pair in every selected theme meets AA 4.5,
//       exit 1 and list each failing cell otherwise. On the real Prism
//       token data this reports 102/102 passing.
//
//   prism-contrast pair <fg> <bg> [--theme light|dark|sunset|all]
//       Print the ratio for one foreground/background pair. Each side
//       may be a "#rrggbb" colour or a token name such as
//       "color-text-default" (resolved through the theme data).
//
//   prism-contrast --help | --version
//
// Options:
//   --data-dir <path>   Directory holding resolved-colors.json and
//                       contrast-table.json (default: "data", i.e. the
//                       repo's data/ directory when run from the repo
//                       root). The test suite passes ../data.
//
// Exit codes: 0 on success (or on a clean check), 1 when the check
// finds AA failures, 2 on usage errors or unreadable data.
//
// Copyright (c) 2026 Ali Berrehail. MIT License.

#include <algorithm>
#include <cctype>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "prism/contrast.hpp"

namespace {

const char* kVersion = "prism-contrast 0.1.0 (Prism 0.3.0 token data)";

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

std::string toLower(const std::string& text) {
  std::string out = text;
  for (char& c : out) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  return out;
}

// Format a ratio with exactly 4 decimal places, as the fixture stores
// them ("17.8525", "16.2960"). Used by the json/csv output.
std::string ratio4(double ratio) {
  std::ostringstream out;
  out << std::fixed << std::setprecision(4) << ratio;
  return out.str();
}

// Format a ratio with 2 decimal places for the text table ("17.85").
std::string ratio2(double ratio) {
  std::ostringstream out;
  out << std::fixed << std::setprecision(2) << ratio;
  return out.str();
}

void printUsage(std::ostream& out) {
  out << "prism-contrast — WCAG 2.2 contrast ratios for the Prism design system\n"
         "\n"
         "Usage:\n"
         "  prism-contrast table [--format text|json|csv] [--theme THEME]\n"
         "  prism-contrast check [--theme THEME]\n"
         "  prism-contrast pair <fg> <bg> [--theme THEME]\n"
         "  prism-contrast --help | --version\n"
         "\n"
         "Commands:\n"
         "  table   Print the 34-pair contrast table for every theme.\n"
         "  check   Fail (exit 1) and list every pair below AA 4.5.\n"
         "  pair    Print the ratio for one foreground/background pair.\n"
         "          Each side is a \"#rrggbb\" colour or a token name\n"
         "          such as color-text-default.\n"
         "\n"
         "Options:\n"
         "  --format text|json|csv   Output format for `table` (default: text).\n"
         "  --theme light|dark|sunset|all\n"
         "                           Restrict output to one theme (default: all).\n"
         "  --data-dir <path>        Directory with resolved-colors.json and\n"
         "                           contrast-table.json (default: data).\n"
         "\n"
         "Exit codes: 0 success, 1 AA failures found by `check`,\n"
         "            2 usage error or unreadable data.\n";
}

// ---------------------------------------------------------------------------
// Option parsing
// ---------------------------------------------------------------------------

struct Options {
  std::string command;
  std::string format = "text";
  std::string theme = "all";
  std::string dataDir = "data";
  std::vector<std::string> positional;
};

bool parseOptions(int argc, char** argv, Options& options, std::string& error) {
  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    if (arg == "--help" || arg == "-h") {
      options.command = "--help";
      return true;
    }
    if (arg == "--version") {
      options.command = "--version";
      return true;
    }
    if (arg == "--format" || arg == "--theme" || arg == "--data-dir") {
      if (i + 1 >= argc) {
        error = "Option '" + arg + "' needs a value.";
        return false;
      }
      const std::string value = argv[++i];
      if (arg == "--format") {
        options.format = toLower(value);
      } else if (arg == "--theme") {
        options.theme = toLower(value);
      } else {
        options.dataDir = value;
      }
      continue;
    }
    if (arg.rfind("--", 0) == 0) {
      error = "Unknown option '" + arg + "'.";
      return false;
    }
    if (options.command.empty()) {
      options.command = arg;
    } else {
      options.positional.push_back(arg);
    }
  }
  return true;
}

bool validTheme(const std::string& theme) {
  if (theme == "all") return true;
  return std::find(prism::kThemes.begin(), prism::kThemes.end(), theme) !=
         prism::kThemes.end();
}

// Theme indices to include, in kThemes order.
std::vector<std::size_t> selectedThemes(const std::string& theme) {
  std::vector<std::size_t> selected;
  for (std::size_t i = 0; i < prism::kThemes.size(); ++i) {
    if (theme == "all" || theme == prism::kThemes[i]) selected.push_back(i);
  }
  return selected;
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

struct Data {
  prism::ThemeColors themes;
  prism::ContrastTableFixture fixture;
  std::vector<prism::PairResult> table;
};

bool loadData(const Options& options, Data& data, std::string& error) {
  const std::string colorsPath = options.dataDir + "/resolved-colors.json";
  const std::string tablePath = options.dataDir + "/contrast-table.json";
  try {
    data.themes = prism::loadResolvedColors(colorsPath);
    data.fixture = prism::loadContrastTable(tablePath);
  } catch (const prism::ContrastError& e) {
    error = e.what();
    return false;
  }
  std::vector<prism::ContrastPair> pairs;
  pairs.reserve(data.fixture.pairs.size());
  for (const prism::ExpectedPair& expected : data.fixture.pairs) {
    pairs.push_back(expected.pair);
  }
  try {
    data.table = prism::computeContrastTable(data.themes, pairs);
  } catch (const prism::ContrastError& e) {
    error = e.what();
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

void printTableText(const Data& data, const std::vector<std::size_t>& themes) {
  // Column widths: fg token, bg token, then one ratio column per theme.
  std::size_t fgWidth = 2;
  std::size_t bgWidth = 2;
  for (const prism::PairResult& row : data.table) {
    fgWidth = std::max(fgWidth, row.pair.fg.size());
    bgWidth = std::max(bgWidth, row.pair.bg.size());
  }
  std::cout << std::left << std::setw(static_cast<int>(fgWidth)) << "fg" << "  "
            << std::setw(static_cast<int>(bgWidth)) << "bg" << "  ";
  for (const std::size_t t : themes) {
    std::cout << std::right << std::setw(8) << prism::kThemes[t];
  }
  std::cout << "   verdict\n";
  std::cout << std::string(fgWidth + bgWidth + 2 + themes.size() * 8 + 11, '-') << "\n";
  for (const prism::PairResult& row : data.table) {
    std::cout << std::left << std::setw(static_cast<int>(fgWidth)) << row.pair.fg << "  "
              << std::setw(static_cast<int>(bgWidth)) << row.pair.bg << "  ";
    prism::Verdict worst = prism::Verdict::kAaa;
    for (const std::size_t t : themes) {
      const double ratio = row.ratios[t];
      std::cout << std::right << std::setw(8) << ratio2(ratio);
      const prism::Verdict verdict = prism::verdictFor(ratio);
      if (static_cast<int>(verdict) < static_cast<int>(worst)) worst = verdict;
    }
    std::cout << "   " << prism::verdictName(worst) << "\n";
  }
  std::cout << data.table.size() << " pairs x " << themes.size() << " theme(s) = "
            << data.table.size() * themes.size() << " checks. "
            << "AA threshold " << prism::kAaRatio << ":1.\n";
}

void printTableJson(const Data& data, const std::vector<std::size_t>& themes) {
  std::cout << "{\n  \"aaThreshold\": " << prism::kAaRatio << ",\n  \"pairs\": [";
  bool firstPair = true;
  for (const prism::PairResult& row : data.table) {
    std::cout << (firstPair ? "\n" : ",\n") << "    {\n"
              << "      \"fg\": \"" << row.pair.fg << "\",\n"
              << "      \"bg\": \"" << row.pair.bg << "\",\n"
              << "      \"ratios\": {";
    bool firstTheme = true;
    for (const std::size_t t : themes) {
      std::cout << (firstTheme ? " " : ", ") << "\"" << prism::kThemes[t]
                << "\": " << ratio4(row.ratios[t]);
      firstTheme = false;
    }
    std::cout << " }\n    }";
    firstPair = false;
  }
  std::cout << "\n  ]\n}\n";
}

void printTableCsv(const Data& data, const std::vector<std::size_t>& themes) {
  std::cout << "fg,bg";
  for (const std::size_t t : themes) std::cout << "," << prism::kThemes[t];
  std::cout << ",verdict\n";
  for (const prism::PairResult& row : data.table) {
    std::cout << row.pair.fg << "," << row.pair.bg;
    prism::Verdict worst = prism::Verdict::kAaa;
    for (const std::size_t t : themes) {
      std::cout << "," << ratio4(row.ratios[t]);
      const prism::Verdict verdict = prism::verdictFor(row.ratios[t]);
      if (static_cast<int>(verdict) < static_cast<int>(worst)) worst = verdict;
    }
    std::cout << "," << prism::verdictName(worst) << "\n";
  }
}

int runTable(const Options& options) {
  Data data;
  std::string error;
  if (!loadData(options, data, error)) {
    std::cerr << "prism-contrast: " << error << "\n";
    return 2;
  }
  const std::vector<std::size_t> themes = selectedThemes(options.theme);
  if (options.format == "json") {
    printTableJson(data, themes);
  } else if (options.format == "csv") {
    printTableCsv(data, themes);
  } else {
    printTableText(data, themes);
  }
  return 0;
}

int runCheck(const Options& options) {
  Data data;
  std::string error;
  if (!loadData(options, data, error)) {
    std::cerr << "prism-contrast: " << error << "\n";
    return 2;
  }
  const std::vector<std::size_t> themes = selectedThemes(options.theme);
  int failures = 0;
  int total = 0;
  double worstRatio = 21.0;
  std::string worstCell;
  for (const prism::PairResult& row : data.table) {
    for (const std::size_t t : themes) {
      ++total;
      const double ratio = row.ratios[t];
      if (ratio < worstRatio) {
        worstRatio = ratio;
        worstCell = row.pair.fg + " on " + row.pair.bg + " (" + prism::kThemes[t] + ")";
      }
      if (ratio < prism::kAaRatio) {
        ++failures;
        std::cout << "FAIL  " << row.pair.fg << " on " << row.pair.bg << " ("
                  << prism::kThemes[t] << "): " << ratio2(ratio) << ":1 is below AA "
                  << prism::kAaRatio << ":1\n";
      }
    }
  }
  const int passed = total - failures;
  std::cout << passed << "/" << total << " checks pass AA " << prism::kAaRatio << ":1";
  std::cout << " (lowest ratio " << ratio2(worstRatio) << ":1, " << worstCell << ").\n";
  if (failures > 0) {
    std::cout << failures << " pair(s) below AA.\n";
    return 1;
  }
  return 0;
}

// Resolve one side of a `pair` argument: a hex colour is used as-is,
// anything else is treated as a token name in the given theme.
std::string resolveSide(const Data& data, const std::string& arg,
                        const std::string& theme) {
  try {
    const prism::Rgb colour = prism::parseHex(arg);
    return prism::toHex(colour);
  } catch (const prism::ContrastError&) {
    // Not a colour: it must be a token name.
  }
  return prism::resolveToken(data.themes, theme, arg);
}

int runPair(const Options& options) {
  if (options.positional.size() != 2) {
    std::cerr << "prism-contrast: `pair` needs exactly two arguments: <fg> <bg>.\n"
                 "Each side is a \"#rrggbb\" colour or a token name.\n";
    return 2;
  }
  Data data;
  std::string error;
  if (!loadData(options, data, error)) {
    std::cerr << "prism-contrast: " << error << "\n";
    return 2;
  }
  const std::vector<std::size_t> themes = selectedThemes(options.theme);
  for (const std::size_t t : themes) {
    std::string fgHex;
    std::string bgHex;
    try {
      fgHex = resolveSide(data, options.positional[0], prism::kThemes[t]);
      bgHex = resolveSide(data, options.positional[1], prism::kThemes[t]);
    } catch (const prism::ContrastError& e) {
      std::cerr << "prism-contrast: " << e.what() << "\n";
      return 2;
    }
    const double ratio = prism::contrastRatio(fgHex, bgHex);
    std::cout << prism::kThemes[t] << ": " << fgHex << " on " << bgHex << " = "
              << ratio4(ratio) << ":1 (" << prism::verdictName(prism::verdictFor(ratio))
              << "; AA " << (prism::meetsAa(ratio) ? "pass" : "fail")
              << ", AA large " << (prism::meetsAaLarge(ratio) ? "pass" : "fail")
              << ", AAA " << (prism::meetsAaa(ratio) ? "pass" : "fail") << ")\n";
  }
  return 0;
}

}  // namespace

int main(int argc, char** argv) {
  Options options;
  std::string error;
  if (!parseOptions(argc, argv, options, error)) {
    std::cerr << "prism-contrast: " << error << "\n";
    printUsage(std::cerr);
    return 2;
  }
  if (options.command == "--help") {
    printUsage(std::cout);
    return 0;
  }
  if (options.command == "--version") {
    std::cout << kVersion << "\n";
    return 0;
  }
  if (options.command.empty()) {
    std::cerr << "prism-contrast: no command given.\n";
    printUsage(std::cerr);
    return 2;
  }
  if (!validTheme(options.theme)) {
    std::cerr << "prism-contrast: unknown theme '" << options.theme
              << "' (expected light, dark, sunset, or all).\n";
    return 2;
  }
  if (options.format != "text" && options.format != "json" && options.format != "csv") {
    std::cerr << "prism-contrast: unknown format '" << options.format
              << "' (expected text, json, or csv).\n";
    return 2;
  }
  if (options.command == "table") return runTable(options);
  if (options.command == "check") return runCheck(options);
  if (options.command == "pair") return runPair(options);
  std::cerr << "prism-contrast: unknown command '" << options.command << "'.\n";
  printUsage(std::cerr);
  return 2;
}
