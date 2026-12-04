// json.cpp — implementation of the small JSON reader declared in
// prism/json.hpp. Recursive-descent parser, strict RFC 8259 grammar,
// written from scratch for this project (no third-party JSON code).
//
// Copyright (c) 2026 Ali Berrehail. MIT License.

#include "prism/json.hpp"

#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <utility>

namespace prism::json {
namespace {

// ---------------------------------------------------------------------------
// Parser — one instance per document, walking the input with an index.
// ---------------------------------------------------------------------------

class Parser {
 public:
  explicit Parser(const std::string& text) : text_(text) {}

  Value parseDocument() {
    skipWhitespace();
    Value value = parseValue(0);
    skipWhitespace();
    if (pos_ != text_.size()) {
      fail("Unexpected trailing characters after the top-level value");
    }
    return value;
  }

 private:
  const std::string& text_;
  std::size_t pos_ = 0;

  // -- position helpers ----------------------------------------------------

  [[noreturn]] void fail(const std::string& message) const {
    std::size_t line = 1;
    std::size_t column = 1;
    for (std::size_t i = 0; i < pos_ && i < text_.size(); ++i) {
      if (text_[i] == '\n') {
        ++line;
        column = 1;
      } else {
        ++column;
      }
    }
    std::ostringstream out;
    out << message << " (offset " << pos_ << ", line " << line << ", column " << column
        << ")";
    throw JsonError(out.str(), pos_, line, column);
  }

  char peek() const { return pos_ < text_.size() ? text_[pos_] : '\0'; }

  char take() {
    if (pos_ >= text_.size()) fail("Unexpected end of input");
    return text_[pos_++];
  }

  void expect(char expected) {
    if (take() != expected) {
      std::string message = "Expected '";
      message += expected;
      message += "'";
      fail(message);
    }
  }

  void expectLiteral(const char* literal) {
    for (const char* p = literal; *p != '\0'; ++p) {
      if (pos_ >= text_.size() || text_[pos_] != *p) {
        fail(std::string("Expected literal '") + literal + "'");
      }
      ++pos_;
    }
  }

  void skipWhitespace() {
    while (pos_ < text_.size()) {
      const char c = text_[pos_];
      if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
        ++pos_;
      } else {
        break;
      }
    }
  }

  // -- values ---------------------------------------------------------------

  Value parseValue(int depth) {
    if (depth > kMaxDepth) fail("Nesting too deep (over the depth limit)");
    skipWhitespace();
    const char c = peek();
    switch (c) {
      case '{':
        return parseObject(depth);
      case '[':
        return parseArray(depth);
      case '"':
        return Value(parseString());
      case 't':
        expectLiteral("true");
        return Value(true);
      case 'f':
        expectLiteral("false");
        return Value(false);
      case 'n':
        expectLiteral("null");
        return Value();
      case '\0':
        fail("Unexpected end of input");
      default:
        if (c == '-' || (c >= '0' && c <= '9')) return Value(parseNumber());
        fail("Unexpected character while parsing a value");
    }
  }

  Value parseObject(int depth) {
    expect('{');
    Value::Object members;
    skipWhitespace();
    if (peek() == '}') {
      ++pos_;
      return Value(std::move(members));
    }
    while (true) {
      skipWhitespace();
      if (peek() != '"') fail("Expected a string key in an object");
      std::string key = parseString();
      skipWhitespace();
      expect(':');
      Value value = parseValue(depth + 1);
      // Duplicate keys: the last value wins. Replace in place so the
      // object keeps a single entry per key in first-seen order.
      bool replaced = false;
      for (auto& member : members) {
        if (member.first == key) {
          member.second = std::move(value);
          replaced = true;
          break;
        }
      }
      if (!replaced) members.emplace_back(std::move(key), std::move(value));
      skipWhitespace();
      const char next = take();
      if (next == '}') break;
      if (next != ',') fail("Expected ',' or '}' in an object");
    }
    return Value(std::move(members));
  }

  Value parseArray(int depth) {
    expect('[');
    Value::Array elements;
    skipWhitespace();
    if (peek() == ']') {
      ++pos_;
      return Value(std::move(elements));
    }
    while (true) {
      elements.push_back(parseValue(depth + 1));
      skipWhitespace();
      const char next = take();
      if (next == ']') break;
      if (next != ',') fail("Expected ',' or ']' in an array");
    }
    return Value(std::move(elements));
  }

  // -- strings ---------------------------------------------------------------

  // Append one Unicode code point as UTF-8.
  static void appendUtf8(std::string& out, std::uint32_t codePoint) {
    if (codePoint <= 0x7F) {
      out += static_cast<char>(codePoint);
    } else if (codePoint <= 0x7FF) {
      out += static_cast<char>(0xC0 | (codePoint >> 6));
      out += static_cast<char>(0x80 | (codePoint & 0x3F));
    } else if (codePoint <= 0xFFFF) {
      out += static_cast<char>(0xE0 | (codePoint >> 12));
      out += static_cast<char>(0x80 | ((codePoint >> 6) & 0x3F));
      out += static_cast<char>(0x80 | (codePoint & 0x3F));
    } else {
      out += static_cast<char>(0xF0 | (codePoint >> 18));
      out += static_cast<char>(0x80 | ((codePoint >> 12) & 0x3F));
      out += static_cast<char>(0x80 | ((codePoint >> 6) & 0x3F));
      out += static_cast<char>(0x80 | (codePoint & 0x3F));
    }
  }

  std::uint32_t parseHex4() {
    std::uint32_t value = 0;
    for (int i = 0; i < 4; ++i) {
      const char c = take();
      value <<= 4;
      if (c >= '0' && c <= '9') {
        value |= static_cast<std::uint32_t>(c - '0');
      } else if (c >= 'a' && c <= 'f') {
        value |= static_cast<std::uint32_t>(c - 'a' + 10);
      } else if (c >= 'A' && c <= 'F') {
        value |= static_cast<std::uint32_t>(c - 'A' + 10);
      } else {
        fail("Invalid hex digit in a \\u escape");
      }
    }
    return value;
  }

  std::string parseString() {
    expect('"');
    std::string out;
    while (true) {
      if (pos_ >= text_.size()) fail("Unterminated string");
      const char c = text_[pos_++];
      if (c == '"') break;
      if (static_cast<unsigned char>(c) < 0x20) {
        fail("Unescaped control character in a string");
      }
      if (c != '\\') {
        out += c;
        continue;
      }
      // Escape sequence.
      const char esc = take();
      switch (esc) {
        case '"': out += '"'; break;
        case '\\': out += '\\'; break;
        case '/': out += '/'; break;
        case 'b': out += '\b'; break;
        case 'f': out += '\f'; break;
        case 'n': out += '\n'; break;
        case 'r': out += '\r'; break;
        case 't': out += '\t'; break;
        case 'u': {
          std::uint32_t cp = parseHex4();
          if (cp >= 0xD800 && cp <= 0xDBFF) {
            // High surrogate: a low surrogate must follow.
            if (pos_ + 1 < text_.size() && text_[pos_] == '\\' && text_[pos_ + 1] == 'u') {
              pos_ += 2;
              const std::uint32_t low = parseHex4();
              if (low >= 0xDC00 && low <= 0xDFFF) {
                cp = 0x10000 + ((cp - 0xD800) << 10) + (low - 0xDC00);
              } else {
                cp = 0xFFFD;  // not a low surrogate: replacement character
              }
            } else {
              cp = 0xFFFD;  // lone high surrogate
            }
          } else if (cp >= 0xDC00 && cp <= 0xDFFF) {
            cp = 0xFFFD;  // lone low surrogate
          }
          appendUtf8(out, cp);
          break;
        }
        default:
          fail("Invalid escape sequence in a string");
      }
    }
    return out;
  }

  // -- numbers ---------------------------------------------------------------

  // Strict JSON number grammar: -?(0 | [1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?
  // The token is validated by hand and converted with strtod; a failed
  // conversion (overflow to infinity) is a parse error.
  double parseNumber() {
    const std::size_t start = pos_;
    if (peek() == '-') ++pos_;
    if (peek() == '0') {
      ++pos_;
    } else if (peek() >= '1' && peek() <= '9') {
      while (peek() >= '0' && peek() <= '9') ++pos_;
    } else {
      fail("Invalid number");
    }
    if (peek() == '.') {
      ++pos_;
      if (!(peek() >= '0' && peek() <= '9')) fail("Expected a digit after the decimal point");
      while (peek() >= '0' && peek() <= '9') ++pos_;
    }
    if (peek() == 'e' || peek() == 'E') {
      ++pos_;
      if (peek() == '+' || peek() == '-') ++pos_;
      if (!(peek() >= '0' && peek() <= '9')) fail("Expected a digit in the exponent");
      while (peek() >= '0' && peek() <= '9') ++pos_;
    }
    const std::string token = text_.substr(start, pos_ - start);
    const double value = std::strtod(token.c_str(), nullptr);
    if (!std::isfinite(value)) fail("Number out of range");
    return value;
  }
};

const char* typeName(Value::Type type) {
  switch (type) {
    case Value::Type::kNull: return "null";
    case Value::Type::kBool: return "boolean";
    case Value::Type::kNumber: return "number";
    case Value::Type::kString: return "string";
    case Value::Type::kArray: return "array";
    case Value::Type::kObject: return "object";
  }
  return "unknown";
}

}  // namespace

// ---------------------------------------------------------------------------
// Value accessors
// ---------------------------------------------------------------------------

bool Value::asBool() const {
  if (type_ != Type::kBool) {
    throw JsonError(std::string("Expected a boolean, got ") + typeName(type_));
  }
  return bool_;
}

double Value::asNumber() const {
  if (type_ != Type::kNumber) {
    throw JsonError(std::string("Expected a number, got ") + typeName(type_));
  }
  return number_;
}

const std::string& Value::asString() const {
  if (type_ != Type::kString) {
    throw JsonError(std::string("Expected a string, got ") + typeName(type_));
  }
  return string_;
}

const Value::Array& Value::asArray() const {
  if (type_ != Type::kArray) {
    throw JsonError(std::string("Expected an array, got ") + typeName(type_));
  }
  return array_;
}

const Value::Object& Value::asObject() const {
  if (type_ != Type::kObject) {
    throw JsonError(std::string("Expected an object, got ") + typeName(type_));
  }
  return object_;
}

const Value* Value::find(const std::string& key) const {
  if (type_ != Type::kObject) return nullptr;
  for (const auto& member : object_) {
    if (member.first == key) return &member.second;
  }
  return nullptr;
}

const Value& Value::at(const std::string& key) const {
  const Value* found = find(key);
  if (found == nullptr) {
    throw JsonError("Missing object key: '" + key + "'");
  }
  return *found;
}

const Value& Value::at(std::size_t index) const {
  if (type_ != Type::kArray) {
    throw JsonError("Cannot index a non-array value");
  }
  if (index >= array_.size()) {
    throw JsonError("Array index out of range: " + std::to_string(index));
  }
  return array_[index];
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

Value parse(const std::string& text) {
  Parser parser(text);
  return parser.parseDocument();
}

std::string readFile(const std::string& path) {
  std::ifstream in(path, std::ios::binary);
  if (!in) {
    throw std::runtime_error("Cannot open file: " + path);
  }
  std::ostringstream contents;
  contents << in.rdbuf();
  if (in.bad()) {
    throw std::runtime_error("Failed while reading file: " + path);
  }
  return contents.str();
}

Value parseFile(const std::string& path) {
  std::string text;
  try {
    text = readFile(path);
  } catch (const std::runtime_error& error) {
    throw JsonError(error.what());
  }
  try {
    return parse(text);
  } catch (const JsonError& error) {
    // Re-report with the file name so the caller knows which fixture
    // failed; the original message already carries the position.
    throw JsonError(std::string("In file '") + path + "': " + error.what(),
                    error.offset(), error.line(), error.column());
  }
}

}  // namespace prism::json
