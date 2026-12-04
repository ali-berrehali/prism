// json.hpp — a small, dependency-free JSON reader.
//
// Prism needs to read exactly two JSON files (data/resolved-colors.json
// and data/contrast-table.json), and the project deliberately avoids
// pulling in a third-party JSON library for that. This reader is a
// from-scratch recursive-descent parser for the JSON value grammar
// (RFC 8259), written for this project only.
//
// What it supports:
//   - Objects, arrays, strings, numbers, true/false/null.
//   - String escapes: \" \\ \/ \b \f \n \r \t and \uXXXX, including
//     surrogate pairs (\uD83D\uDE00 decodes to the single UTF-8 code
//     point U+1F600). Lone surrogates are replaced with U+FFFD.
//   - Numbers: integers, fractions, exponents, all stored as double.
//     (The fixture files only carry small non-negative ratios and
//     token counts, so double precision is more than enough.)
//   - Arbitrary nesting up to a depth limit, so a hostile file cannot
//     exhaust the stack.
//
// What it deliberately does NOT support (documented limits):
//   - Duplicate object keys: the last value wins, silently. The
//     fixture files have no duplicates; a validator that cared would
//     reject them instead.
//   - Numbers are not preserved textually: "1.0" and "1" both become
//     the double 1.0. Callers that need exact decimal text should not
//     use this reader.
//   - No streaming or incremental parsing: the whole document is held
//     in memory as a Value tree. The fixture files are under 10 KB.
//   - No comments, trailing commas, or single quotes: strict JSON only.
//     Anything else is a parse error with a position.
//
// Errors are reported as JsonError, which carries the byte offset and
// the 1-based line and column where parsing stopped, so a malformed
// fixture can be located quickly.
//
// Copyright (c) 2026 Ali Berrehail. MIT License.

#ifndef PRISM_JSON_HPP
#define PRISM_JSON_HPP

#include <cstddef>
#include <map>
#include <stdexcept>
#include <string>
#include <vector>

namespace prism::json {

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/// Thrown when a document is not valid JSON, or when a value is used as
/// the wrong type. Carries the byte offset and line/column of the
/// failure for parse errors (0 when the error is a type error).
class JsonError : public std::runtime_error {
 public:
  JsonError(const std::string& message, std::size_t offset, std::size_t line,
            std::size_t column)
      : std::runtime_error(message), offset_(offset), line_(line), column_(column) {}

  explicit JsonError(const std::string& message)
      : std::runtime_error(message), offset_(0), line_(0), column_(0) {}

  std::size_t offset() const { return offset_; }
  std::size_t line() const { return line_; }
  std::size_t column() const { return column_; }

 private:
  std::size_t offset_;
  std::size_t line_;
  std::size_t column_;
};

// ---------------------------------------------------------------------------
// Value
// ---------------------------------------------------------------------------

/// A parsed JSON value. Objects keep insertion order in `object` (a
/// vector of key/value pairs) because the fixture files list tokens in
/// a meaningful order and a lookup that preserves it is easier to
/// debug; `find()` does the linear scan, which is fine at this size.
class Value {
 public:
  enum class Type { kNull, kBool, kNumber, kString, kArray, kObject };

  using Array = std::vector<Value>;
  using Object = std::vector<std::pair<std::string, Value>>;

  Value() : type_(Type::kNull) {}
  explicit Value(bool value) : type_(Type::kBool), bool_(value) {}
  explicit Value(double value) : type_(Type::kNumber), number_(value) {}
  explicit Value(std::string value) : type_(Type::kString), string_(std::move(value)) {}
  explicit Value(Array value) : type_(Type::kArray), array_(std::move(value)) {}
  explicit Value(Object value) : type_(Type::kObject), object_(std::move(value)) {}

  Type type() const { return type_; }
  bool isNull() const { return type_ == Type::kNull; }
  bool isBool() const { return type_ == Type::kBool; }
  bool isNumber() const { return type_ == Type::kNumber; }
  bool isString() const { return type_ == Type::kString; }
  bool isArray() const { return type_ == Type::kArray; }
  bool isObject() const { return type_ == Type::kObject; }

  /// Accessors. Each throws JsonError when the value has another type,
  /// naming the expected and actual types.
  bool asBool() const;
  double asNumber() const;
  const std::string& asString() const;
  const Array& asArray() const;
  const Object& asObject() const;

  /// Object lookup by key. Returns nullptr when the value is not an
  /// object or the key is absent. Duplicate keys are collapsed at parse
  /// time (the last value wins), so at most one entry per key exists.
  const Value* find(const std::string& key) const;

  /// Object lookup that throws JsonError naming the missing key.
  const Value& at(const std::string& key) const;

  /// Array element access with bounds checking (throws JsonError).
  const Value& at(std::size_t index) const;

 private:
  Type type_;
  bool bool_ = false;
  double number_ = 0.0;
  std::string string_;
  Array array_;
  Object object_;
};

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

/// Maximum nesting depth accepted (objects/arrays). Deeper input is a
/// JsonError instead of a stack overflow.
inline constexpr int kMaxDepth = 128;

/// Parse a JSON document. Leading and trailing whitespace is allowed;
/// anything after the top-level value (other than whitespace) is an
/// error. Throws JsonError with position information on failure.
Value parse(const std::string& text);

/// Read a file and parse it as JSON. Throws JsonError when the file
/// cannot be opened or read, and JsonError with position information
/// when the contents are not valid JSON.
Value parseFile(const std::string& path);

/// Read a whole file into a string. Throws std::runtime_error (not
/// JsonError) when the file cannot be opened or read.
std::string readFile(const std::string& path);

}  // namespace prism::json

#endif  // PRISM_JSON_HPP
