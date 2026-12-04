/*
 * prism/guard.c — Prism design-system contrast guardrail library.
 *
 * Implements the public API declared in prism/guard.h:
 *
 *   1. WCAG 2.2 relative luminance and contrast ratio. The formula is
 *      a direct port of src/lib/contrast.ts: each sRGB channel is
 *      linearised with threshold 0.03928 and exponent 2.4, then the
 *      channels are weighted 0.2126 / 0.7152 / 0.0722. The ratio of
 *      two luminances L1 >= L2 is (L1 + 0.05) / (L2 + 0.05).
 *   2. Strict hex parsing, including the 3-digit #rgb form.
 *   3. Policy verdicts for the WCAG 2.2 AA / AAA thresholds.
 *   4. A hand-written JSON reader (recursive descent, no external
 *      library) for the Prism data files.
 *   5. Loaders for data/resolved-colors.json and
 *      data/contrast-table.json, plus the full-table check that
 *      recomputes every pair x theme ratio and compares it with the
 *      expected value from the table file.
 *
 * Everything here is written from scratch for Prism. The only
 * external dependency is libm (pow, fabs, strtod).
 *
 * Copyright (c) 2026 Ali Berrehail. MIT License.
 */

#include "prism/guard.h"

#include <ctype.h>
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* ------------------------------------------------------------------ */
/* Small internal helpers                                              */
/* ------------------------------------------------------------------ */

/** Write a formatted message into errbuf (no-op when errbuf is NULL). */
static void set_error(char *errbuf, size_t errbuf_size, const char *fmt, ...) {
    va_list args;
    if (errbuf == NULL || errbuf_size == 0) {
        return;
    }
    va_start(args, fmt);
    vsnprintf(errbuf, errbuf_size, fmt, args);
    va_end(args);
}

/** Growable-array helper: append one element, growing capacity as needed. */
static int grow_array(void **array, size_t *capacity, size_t needed,
                      size_t elem_size) {
    size_t new_capacity;
    void *grown;
    if (*capacity >= needed) {
        return PRISM_OK;
    }
    new_capacity = *capacity == 0 ? 8 : *capacity * 2;
    while (new_capacity < needed) {
        new_capacity *= 2;
    }
    grown = realloc(*array, new_capacity * elem_size);
    if (grown == NULL) {
        return PRISM_ERR_NO_MEMORY;
    }
    *array = grown;
    *capacity = new_capacity;
    return PRISM_OK;
}

/** Read a whole file into a NUL-terminated buffer. Caller frees *out. */
static int read_file(const char *path, char **out, char *errbuf, size_t errbuf_size) {
    FILE *file = NULL;
    long size = 0;
    size_t read = 0;
    char *buffer = NULL;

    if (path == NULL || out == NULL) {
        return PRISM_ERR_NULL;
    }
    file = fopen(path, "rb");
    if (file == NULL) {
        set_error(errbuf, errbuf_size, "cannot open file: %s", path);
        return PRISM_ERR_IO;
    }
    if (fseek(file, 0, SEEK_END) != 0 || (size = ftell(file)) < 0 ||
        fseek(file, 0, SEEK_SET) != 0) {
        set_error(errbuf, errbuf_size, "cannot measure file: %s", path);
        fclose(file);
        return PRISM_ERR_IO;
    }
    buffer = malloc((size_t)size + 1);
    if (buffer == NULL) {
        fclose(file);
        return PRISM_ERR_NO_MEMORY;
    }
    read = fread(buffer, 1, (size_t)size, file);
    fclose(file);
    if (read != (size_t)size) {
        set_error(errbuf, errbuf_size, "short read on file: %s", path);
        free(buffer);
        return PRISM_ERR_IO;
    }
    buffer[size] = '\0';
    *out = buffer;
    return PRISM_OK;
}

/* ------------------------------------------------------------------ */
/* Error strings                                                       */
/* ------------------------------------------------------------------ */

const char *prism_error_string(int code) {
    switch (code) {
    case PRISM_OK:
        return "ok";
    case PRISM_ERR_NULL:
        return "null argument";
    case PRISM_ERR_EMPTY:
        return "empty input";
    case PRISM_ERR_BAD_LENGTH:
        return "wrong length";
    case PRISM_ERR_BAD_CHAR:
        return "invalid character";
    case PRISM_ERR_IO:
        return "input/output error";
    case PRISM_ERR_JSON:
        return "invalid JSON";
    case PRISM_ERR_NOT_FOUND:
        return "not found";
    case PRISM_ERR_NO_MEMORY:
        return "out of memory";
    case PRISM_ERR_TOO_DEEP:
        return "JSON nesting too deep";
    case PRISM_ERR_OVERFLOW:
        return "buffer overflow";
    case PRISM_ERR_BAD_VALUE:
        return "invalid value";
    case PRISM_ERR_TOO_MANY:
        return "too many entries";
    default:
        return "unknown error";
    }
}

/* ------------------------------------------------------------------ */
/* Hex parsing                                                         */
/* ------------------------------------------------------------------ */

/** Value of one hex digit, or -1 when the character is not hex. */
static int hex_digit_value(char c) {
    if (c >= '0' && c <= '9') {
        return c - '0';
    }
    if (c >= 'a' && c <= 'f') {
        return c - 'a' + 10;
    }
    if (c >= 'A' && c <= 'F') {
        return c - 'A' + 10;
    }
    return -1;
}

int prism_parse_hex(const char *hex, uint8_t rgb[3]) {
    const char *digits = NULL;
    size_t len = 0;
    size_t i = 0;
    int short_form = 0;

    if (hex == NULL || rgb == NULL) {
        return PRISM_ERR_NULL;
    }
    if (hex[0] == '\0') {
        return PRISM_ERR_EMPTY;
    }
    digits = hex;
    if (digits[0] == '#') {
        digits++;
        if (digits[0] == '\0') {
            return PRISM_ERR_BAD_LENGTH;
        }
    }
    len = strlen(digits);
    if (len == 3) {
        short_form = 1;
    } else if (len == 6) {
        short_form = 0;
    } else {
        return PRISM_ERR_BAD_LENGTH;
    }
    for (i = 0; i < len; i++) {
        if (hex_digit_value(digits[i]) < 0) {
            return PRISM_ERR_BAD_CHAR;
        }
    }
    for (i = 0; i < 3; i++) {
        if (short_form) {
            int nibble = hex_digit_value(digits[i]);
            rgb[i] = (uint8_t)(nibble * 16 + nibble);
        } else {
            int hi = hex_digit_value(digits[2 * i]);
            int lo = hex_digit_value(digits[2 * i + 1]);
            rgb[i] = (uint8_t)(hi * 16 + lo);
        }
    }
    return PRISM_OK;
}

/* ------------------------------------------------------------------ */
/* WCAG 2.2 luminance and contrast ratio                               */
/* ------------------------------------------------------------------ */

double prism_channel_linear(double value) {
    if (value <= 0.03928) {
        return value / 12.92;
    }
    return pow((value + 0.055) / 1.055, 2.4);
}

double prism_luminance_rgb(const uint8_t rgb[3]) {
    double r = prism_channel_linear(rgb[0] / 255.0);
    double g = prism_channel_linear(rgb[1] / 255.0);
    double b = prism_channel_linear(rgb[2] / 255.0);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

int prism_luminance_hex(const char *hex, double *out) {
    uint8_t rgb[3];
    int rc = 0;
    if (out == NULL) {
        return PRISM_ERR_NULL;
    }
    rc = prism_parse_hex(hex, rgb);
    if (rc != PRISM_OK) {
        return rc;
    }
    *out = prism_luminance_rgb(rgb);
    return PRISM_OK;
}

double prism_contrast_ratio_rgb(const uint8_t fg[3], const uint8_t bg[3]) {
    double l1 = prism_luminance_rgb(fg);
    double l2 = prism_luminance_rgb(bg);
    double lighter = l1 > l2 ? l1 : l2;
    double darker = l1 > l2 ? l2 : l1;
    return (lighter + 0.05) / (darker + 0.05);
}

int prism_contrast_ratio_hex(const char *fg, const char *bg, double *out) {
    uint8_t fg_rgb[3];
    uint8_t bg_rgb[3];
    int rc = 0;
    if (out == NULL) {
        return PRISM_ERR_NULL;
    }
    rc = prism_parse_hex(fg, fg_rgb);
    if (rc != PRISM_OK) {
        return rc;
    }
    rc = prism_parse_hex(bg, bg_rgb);
    if (rc != PRISM_OK) {
        return rc;
    }
    *out = prism_contrast_ratio_rgb(fg_rgb, bg_rgb);
    return PRISM_OK;
}

/* ------------------------------------------------------------------ */
/* Policy verdicts                                                     */
/* ------------------------------------------------------------------ */

prism_verdict prism_verdict_for(double ratio) {
    if (ratio >= PRISM_AAA_NORMAL) {
        return PRISM_VERDICT_AAA;
    }
    if (ratio >= PRISM_AA_NORMAL) {
        return PRISM_VERDICT_AA_NORMAL;
    }
    if (ratio >= PRISM_AA_LARGE) {
        return PRISM_VERDICT_AA_LARGE;
    }
    return PRISM_VERDICT_FAIL;
}

const char *prism_verdict_label(prism_verdict verdict) {
    switch (verdict) {
    case PRISM_VERDICT_AAA:
        return "AAA";
    case PRISM_VERDICT_AA_NORMAL:
        return "AA";
    case PRISM_VERDICT_AA_LARGE:
        return "AA large";
    case PRISM_VERDICT_FAIL:
    default:
        return "FAIL";
    }
}

int prism_passes_aa_normal(double ratio) {
    return ratio >= PRISM_AA_NORMAL;
}

int prism_passes_aa_large(double ratio) {
    return ratio >= PRISM_AA_LARGE;
}

int prism_passes_aaa_normal(double ratio) {
    return ratio >= PRISM_AAA_NORMAL;
}

/* ------------------------------------------------------------------ */
/* Hand-written JSON reader                                            */
/*                                                                     */
/* Recursive-descent parser over a NUL-terminated document. It        */
/* builds a tree of prism_json_value nodes. The grammar it accepts    */
/* is JSON as written by the Prism data files: objects, arrays,        */
/* strings, numbers, true/false/null. Documented limits: only the     */
/* \" and \\ escapes are recognised inside strings; any other escape  */
/* (including \n and \uXXXX) is a parse error, as are control         */
/* characters inside strings and nesting deeper than                  */
/* PRISM_JSON_MAX_DEPTH. Numbers go through strtod and are stored     */
/* as double.                                                          */
/* ------------------------------------------------------------------ */

/** Parser state: a cursor into the document plus error reporting. */
typedef struct json_parser {
    const char *text;   /**< Whole document (NUL-terminated). */
    size_t pos;         /**< Current offset into text. */
    size_t len;         /**< strlen(text). */
    int depth;          /**< Current nesting depth. */
    char *errbuf;
    size_t errbuf_size;
} json_parser;

/** Record a parse error at the current position. */
static int json_fail(json_parser *parser, const char *message) {
    set_error(parser->errbuf, parser->errbuf_size,
              "JSON parse error at offset %zu: %s", parser->pos, message);
    return PRISM_ERR_JSON;
}

/** Allocate a fresh value node of the given type. */
static prism_json_value *json_new_value(prism_json_type type) {
    prism_json_value *value = calloc(1, sizeof(*value));
    if (value != NULL) {
        value->type = type;
    }
    return value;
}

static void skip_whitespace(json_parser *parser) {
    while (parser->pos < parser->len) {
        char c = parser->text[parser->pos];
        if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
            parser->pos++;
        } else {
            break;
        }
    }
}

static int parse_value(json_parser *parser, prism_json_value **out);

static int parse_string_raw(json_parser *parser, char **out) {
    size_t start = 0;
    size_t cap = 0;
    size_t len = 0;
    char *buffer = NULL;

    /* Caller guarantees text[pos] == '"'. */
    parser->pos++;
    start = parser->pos;
    (void)start;

    cap = 32;
    buffer = malloc(cap);
    if (buffer == NULL) {
        return PRISM_ERR_NO_MEMORY;
    }
    while (parser->pos < parser->len) {
        char c = parser->text[parser->pos];
        if (c == '"') {
            parser->pos++;
            buffer[len] = '\0';
            *out = buffer;
            return PRISM_OK;
        }
        if (c == '\\') {
            char esc = '\0';
            parser->pos++;
            if (parser->pos >= parser->len) {
                break;
            }
            esc = parser->text[parser->pos];
            /* Only \" and \\ are recognised; everything else is an error. */
            if (esc != '"' && esc != '\\') {
                free(buffer);
                return json_fail(parser, "unsupported string escape (only \\\" and \\\\ are supported)");
            }
            if (len + 1 >= cap) {
                char *grown = NULL;
                cap *= 2;
                grown = realloc(buffer, cap);
                if (grown == NULL) {
                    free(buffer);
                    return PRISM_ERR_NO_MEMORY;
                }
                buffer = grown;
            }
            buffer[len++] = esc;
            parser->pos++;
            continue;
        }
        if ((unsigned char)c < 0x20) {
            free(buffer);
            return json_fail(parser, "control character inside string");
        }
        if (len + 1 >= cap) {
            char *grown = NULL;
            cap *= 2;
            grown = realloc(buffer, cap);
            if (grown == NULL) {
                free(buffer);
                return PRISM_ERR_NO_MEMORY;
            }
            buffer = grown;
        }
        buffer[len++] = c;
        parser->pos++;
    }
    free(buffer);
    return json_fail(parser, "unterminated string");
}

static int parse_number(json_parser *parser, prism_json_value **out) {
    const char *start = parser->text + parser->pos;
    char *end = NULL;
    double number = 0.0;
    prism_json_value *value = NULL;

    number = strtod(start, &end);
    if (end == start) {
        return json_fail(parser, "expected a number");
    }
    value = json_new_value(PRISM_JSON_NUMBER);
    if (value == NULL) {
        return PRISM_ERR_NO_MEMORY;
    }
    value->as.number = number;
    parser->pos += (size_t)(end - start);
    *out = value;
    return PRISM_OK;
}

static int parse_literal(json_parser *parser, const char *word,
                         prism_json_type type, int boolean,
                         prism_json_value **out) {
    size_t word_len = strlen(word);
    prism_json_value *value = NULL;

    if (strncmp(parser->text + parser->pos, word, word_len) != 0) {
        return json_fail(parser, "unexpected token");
    }
    parser->pos += word_len;
    value = json_new_value(type);
    if (value == NULL) {
        return PRISM_ERR_NO_MEMORY;
    }
    if (type == PRISM_JSON_BOOL) {
        value->as.boolean = boolean;
    }
    *out = value;
    return PRISM_OK;
}

static int parse_array(json_parser *parser, prism_json_value **out) {
    prism_json_value *value = NULL;
    int rc = 0;

    /* Caller guarantees text[pos] == '['. */
    parser->pos++;
    value = json_new_value(PRISM_JSON_ARRAY);
    if (value == NULL) {
        return PRISM_ERR_NO_MEMORY;
    }
    skip_whitespace(parser);
    if (parser->pos < parser->len && parser->text[parser->pos] == ']') {
        parser->pos++;
        *out = value;
        return PRISM_OK;
    }
    for (;;) {
        prism_json_value *item = NULL;
        rc = parse_value(parser, &item);
        if (rc != PRISM_OK) {
            prism_json_free(value);
            return rc;
        }
        rc = grow_array((void **)&value->as.array.items,
                        &value->as.array.capacity,
                        value->as.array.count + 1,
                        sizeof(*value->as.array.items));
        if (rc != PRISM_OK) {
            prism_json_free(item);
            prism_json_free(value);
            return rc;
        }
        value->as.array.items[value->as.array.count++] = item;
        skip_whitespace(parser);
        if (parser->pos >= parser->len) {
            prism_json_free(value);
            return json_fail(parser, "unterminated array");
        }
        if (parser->text[parser->pos] == ',') {
            parser->pos++;
            continue;
        }
        if (parser->text[parser->pos] == ']') {
            parser->pos++;
            *out = value;
            return PRISM_OK;
        }
        prism_json_free(value);
        return json_fail(parser, "expected ',' or ']' in array");
    }
}

static int parse_object(json_parser *parser, prism_json_value **out) {
    prism_json_value *value = NULL;
    int rc = 0;

    /* Caller guarantees text[pos] == '{'. */
    parser->pos++;
    value = json_new_value(PRISM_JSON_OBJECT);
    if (value == NULL) {
        return PRISM_ERR_NO_MEMORY;
    }
    skip_whitespace(parser);
    if (parser->pos < parser->len && parser->text[parser->pos] == '}') {
        parser->pos++;
        *out = value;
        return PRISM_OK;
    }
    for (;;) {
        char *key = NULL;
        prism_json_value *member_value = NULL;

        skip_whitespace(parser);
        if (parser->pos >= parser->len || parser->text[parser->pos] != '"') {
            prism_json_free(value);
            return json_fail(parser, "expected a string key in object");
        }
        rc = parse_string_raw(parser, &key);
        if (rc != PRISM_OK) {
            prism_json_free(value);
            return rc;
        }
        skip_whitespace(parser);
        if (parser->pos >= parser->len || parser->text[parser->pos] != ':') {
            free(key);
            prism_json_free(value);
            return json_fail(parser, "expected ':' after object key");
        }
        parser->pos++;
        rc = parse_value(parser, &member_value);
        if (rc != PRISM_OK) {
            free(key);
            prism_json_free(value);
            return rc;
        }
        rc = grow_array((void **)&value->as.object.members,
                        &value->as.object.capacity,
                        value->as.object.count + 1,
                        sizeof(*value->as.object.members));
        if (rc != PRISM_OK) {
            free(key);
            prism_json_free(member_value);
            prism_json_free(value);
            return rc;
        }
        value->as.object.members[value->as.object.count].key = key;
        value->as.object.members[value->as.object.count].value = member_value;
        value->as.object.count++;
        skip_whitespace(parser);
        if (parser->pos >= parser->len) {
            prism_json_free(value);
            return json_fail(parser, "unterminated object");
        }
        if (parser->text[parser->pos] == ',') {
            parser->pos++;
            continue;
        }
        if (parser->text[parser->pos] == '}') {
            parser->pos++;
            *out = value;
            return PRISM_OK;
        }
        prism_json_free(value);
        return json_fail(parser, "expected ',' or '}' in object");
    }
}

static int parse_value(json_parser *parser, prism_json_value **out) {
    int rc = 0;
    prism_json_value *value = NULL;
    char *string = NULL;

    skip_whitespace(parser);
    if (parser->pos >= parser->len) {
        return json_fail(parser, "unexpected end of input");
    }
    if (parser->depth >= PRISM_JSON_MAX_DEPTH) {
        set_error(parser->errbuf, parser->errbuf_size,
                  "JSON nesting exceeds %d levels", PRISM_JSON_MAX_DEPTH);
        return PRISM_ERR_TOO_DEEP;
    }
    switch (parser->text[parser->pos]) {
    case '{':
        parser->depth++;
        rc = parse_object(parser, out);
        parser->depth--;
        return rc;
    case '[':
        parser->depth++;
        rc = parse_array(parser, out);
        parser->depth--;
        return rc;
    case '"':
        rc = parse_string_raw(parser, &string);
        if (rc != PRISM_OK) {
            return rc;
        }
        value = json_new_value(PRISM_JSON_STRING);
        if (value == NULL) {
            free(string);
            return PRISM_ERR_NO_MEMORY;
        }
        value->as.string = string;
        *out = value;
        return PRISM_OK;
    case 't':
        return parse_literal(parser, "true", PRISM_JSON_BOOL, 1, out);
    case 'f':
        return parse_literal(parser, "false", PRISM_JSON_BOOL, 0, out);
    case 'n':
        return parse_literal(parser, "null", PRISM_JSON_NULL, 0, out);
    default:
        if (parser->text[parser->pos] == '-' ||
            isdigit((unsigned char)parser->text[parser->pos])) {
            return parse_number(parser, out);
        }
        return json_fail(parser, "unexpected character");
    }
}

int prism_json_parse(const char *text, prism_json_value **out,
                     char *errbuf, size_t errbuf_size) {
    json_parser parser;
    prism_json_value *value = NULL;
    int rc = 0;

    if (text == NULL || out == NULL) {
        return PRISM_ERR_NULL;
    }
    *out = NULL;
    parser.text = text;
    parser.pos = 0;
    parser.len = strlen(text);
    parser.depth = 0;
    parser.errbuf = errbuf;
    parser.errbuf_size = errbuf_size;

    rc = parse_value(&parser, &value);
    if (rc != PRISM_OK) {
        return rc;
    }
    skip_whitespace(&parser);
    if (parser.pos != parser.len) {
        prism_json_free(value);
        return json_fail(&parser, "trailing characters after top-level value");
    }
    *out = value;
    return PRISM_OK;
}

void prism_json_free(prism_json_value *value) {
    size_t i = 0;
    if (value == NULL) {
        return;
    }
    switch (value->type) {
    case PRISM_JSON_STRING:
        free(value->as.string);
        break;
    case PRISM_JSON_ARRAY:
        for (i = 0; i < value->as.array.count; i++) {
            prism_json_free(value->as.array.items[i]);
        }
        free(value->as.array.items);
        break;
    case PRISM_JSON_OBJECT:
        for (i = 0; i < value->as.object.count; i++) {
            free(value->as.object.members[i].key);
            prism_json_free(value->as.object.members[i].value);
        }
        free(value->as.object.members);
        break;
    default:
        break;
    }
    free(value);
}

prism_json_type prism_json_type_of(const prism_json_value *value) {
    return value == NULL ? PRISM_JSON_NULL : value->type;
}

const prism_json_value *prism_json_object_get(const prism_json_value *object,
                                              const char *key) {
    size_t i = 0;
    if (object == NULL || object->type != PRISM_JSON_OBJECT || key == NULL) {
        return NULL;
    }
    for (i = 0; i < object->as.object.count; i++) {
        if (strcmp(object->as.object.members[i].key, key) == 0) {
            return object->as.object.members[i].value;
        }
    }
    return NULL;
}

const prism_json_value *prism_json_array_get(const prism_json_value *array,
                                             size_t index) {
    if (array == NULL || array->type != PRISM_JSON_ARRAY) {
        return NULL;
    }
    if (index >= array->as.array.count) {
        return NULL;
    }
    return array->as.array.items[index];
}

const char *prism_json_as_string(const prism_json_value *value) {
    if (value == NULL || value->type != PRISM_JSON_STRING) {
        return NULL;
    }
    return value->as.string;
}

int prism_json_as_number(const prism_json_value *value, double *out) {
    if (value == NULL || out == NULL) {
        return PRISM_ERR_NULL;
    }
    if (value->type != PRISM_JSON_NUMBER) {
        return PRISM_ERR_BAD_VALUE;
    }
    *out = value->as.number;
    return PRISM_OK;
}

/* ------------------------------------------------------------------ */
/* Resolved colours: data/resolved-colors.json                         */
/* ------------------------------------------------------------------ */

/** Copy a string into a fixed buffer; fails when it does not fit. */
static int copy_fixed(char *dest, size_t dest_size, const char *src,
                      const char *what, char *errbuf, size_t errbuf_size) {
    if (strlen(src) >= dest_size) {
        set_error(errbuf, errbuf_size, "%s too long: %s", what, src);
        return PRISM_ERR_OVERFLOW;
    }
    strcpy(dest, src);
    return PRISM_OK;
}

int prism_load_resolved_colors(const char *path, prism_colors **out,
                               char *errbuf, size_t errbuf_size) {
    char *text = NULL;
    prism_json_value *root = NULL;
    prism_colors *colors = NULL;
    size_t theme_index = 0;
    int rc = 0;

    if (path == NULL || out == NULL) {
        return PRISM_ERR_NULL;
    }
    *out = NULL;
    rc = read_file(path, &text, errbuf, errbuf_size);
    if (rc != PRISM_OK) {
        return rc;
    }
    rc = prism_json_parse(text, &root, errbuf, errbuf_size);
    free(text);
    if (rc != PRISM_OK) {
        return rc;
    }
    if (root->type != PRISM_JSON_OBJECT) {
        set_error(errbuf, errbuf_size, "%s: top level must be an object", path);
        prism_json_free(root);
        return PRISM_ERR_BAD_VALUE;
    }
    colors = calloc(1, sizeof(*colors));
    if (colors == NULL) {
        prism_json_free(root);
        return PRISM_ERR_NO_MEMORY;
    }
    for (theme_index = 0; theme_index < root->as.object.count; theme_index++) {
        const prism_json_member *theme_member = &root->as.object.members[theme_index];
        const prism_json_value *theme_object = theme_member->value;
        prism_theme *theme = NULL;
        size_t entry_index = 0;

        if (theme_object->type != PRISM_JSON_OBJECT) {
            set_error(errbuf, errbuf_size, "%s: theme '%s' must be an object",
                      path, theme_member->key);
            rc = PRISM_ERR_BAD_VALUE;
            goto fail;
        }
        rc = grow_array((void **)&colors->themes, &colors->capacity,
                        colors->count + 1, sizeof(*colors->themes));
        if (rc != PRISM_OK) {
            goto fail;
        }
        theme = &colors->themes[colors->count];
        memset(theme, 0, sizeof(*theme));
        rc = copy_fixed(theme->name, sizeof(theme->name), theme_member->key,
                        "theme name", errbuf, errbuf_size);
        if (rc != PRISM_OK) {
            goto fail;
        }
        for (entry_index = 0; entry_index < theme_object->as.object.count; entry_index++) {
            const prism_json_member *entry_member = &theme_object->as.object.members[entry_index];
            const char *hex = NULL;
            uint8_t rgb[3];
            prism_color_entry *entry = NULL;

            hex = prism_json_as_string(entry_member->value);
            if (hex == NULL) {
                set_error(errbuf, errbuf_size,
                          "%s: token '%s' in theme '%s' must be a string",
                          path, entry_member->key, theme->name);
                rc = PRISM_ERR_BAD_VALUE;
                goto fail;
            }
            rc = prism_parse_hex(hex, rgb);
            if (rc != PRISM_OK) {
                set_error(errbuf, errbuf_size,
                          "%s: token '%s' in theme '%s' has invalid hex '%s' (%s)",
                          path, entry_member->key, theme->name, hex,
                          prism_error_string(rc));
                rc = PRISM_ERR_BAD_VALUE;
                goto fail;
            }
            rc = grow_array((void **)&theme->entries, &theme->capacity,
                            theme->count + 1, sizeof(*theme->entries));
            if (rc != PRISM_OK) {
                goto fail;
            }
            entry = &theme->entries[theme->count];
            memset(entry, 0, sizeof(*entry));
            rc = copy_fixed(entry->key, sizeof(entry->key), entry_member->key,
                            "token key", errbuf, errbuf_size);
            if (rc != PRISM_OK) {
                goto fail;
            }
            rc = copy_fixed(entry->hex, sizeof(entry->hex), hex,
                            "hex value", errbuf, errbuf_size);
            if (rc != PRISM_OK) {
                goto fail;
            }
            theme->count++;
        }
        colors->count++;
    }
    prism_json_free(root);
    *out = colors;
    return PRISM_OK;

fail:
    prism_colors_free(colors);
    prism_json_free(root);
    return rc;
}

void prism_colors_free(prism_colors *colors) {
    size_t i = 0;
    if (colors == NULL) {
        return;
    }
    for (i = 0; i < colors->count; i++) {
        free(colors->themes[i].entries);
    }
    free(colors->themes);
    free(colors);
}

const prism_theme *prism_find_theme(const prism_colors *colors, const char *name) {
    size_t i = 0;
    if (colors == NULL || name == NULL) {
        return NULL;
    }
    for (i = 0; i < colors->count; i++) {
        if (strcmp(colors->themes[i].name, name) == 0) {
            return &colors->themes[i];
        }
    }
    return NULL;
}

const char *prism_lookup_color(const prism_colors *colors,
                               const char *theme, const char *key) {
    const prism_theme *found = NULL;
    size_t i = 0;
    if (colors == NULL || theme == NULL || key == NULL) {
        return NULL;
    }
    found = prism_find_theme(colors, theme);
    if (found == NULL) {
        return NULL;
    }
    for (i = 0; i < found->count; i++) {
        if (strcmp(found->entries[i].key, key) == 0) {
            return found->entries[i].hex;
        }
    }
    return NULL;
}

/* ------------------------------------------------------------------ */
/* Contrast table: data/contrast-table.json                            */
/* ------------------------------------------------------------------ */

int prism_load_contrast_table(const char *path, prism_table **out,
                              char *errbuf, size_t errbuf_size) {
    char *text = NULL;
    prism_json_value *root = NULL;
    const prism_json_value *pairs = NULL;
    prism_table *table = NULL;
    size_t pair_index = 0;
    int rc = 0;

    if (path == NULL || out == NULL) {
        return PRISM_ERR_NULL;
    }
    *out = NULL;
    rc = read_file(path, &text, errbuf, errbuf_size);
    if (rc != PRISM_OK) {
        return rc;
    }
    rc = prism_json_parse(text, &root, errbuf, errbuf_size);
    free(text);
    if (rc != PRISM_OK) {
        return rc;
    }
    if (root->type != PRISM_JSON_OBJECT) {
        set_error(errbuf, errbuf_size, "%s: top level must be an object", path);
        prism_json_free(root);
        return PRISM_ERR_BAD_VALUE;
    }
    pairs = prism_json_object_get(root, "pairs");
    if (pairs == NULL || pairs->type != PRISM_JSON_ARRAY) {
        set_error(errbuf, errbuf_size, "%s: missing 'pairs' array", path);
        prism_json_free(root);
        return PRISM_ERR_BAD_VALUE;
    }
    table = calloc(1, sizeof(*table));
    if (table == NULL) {
        prism_json_free(root);
        return PRISM_ERR_NO_MEMORY;
    }
    for (pair_index = 0; pair_index < pairs->as.array.count; pair_index++) {
        const prism_json_value *pair_value = pairs->as.array.items[pair_index];
        const prism_json_value *ratios = NULL;
        const char *fg = NULL;
        const char *bg = NULL;
        const char *intent = NULL;
        prism_pair *pair = NULL;
        size_t theme_index = 0;

        if (pair_value->type != PRISM_JSON_OBJECT) {
            set_error(errbuf, errbuf_size, "%s: pair %zu must be an object",
                      path, pair_index);
            rc = PRISM_ERR_BAD_VALUE;
            goto fail;
        }
        fg = prism_json_as_string(prism_json_object_get(pair_value, "fg"));
        bg = prism_json_as_string(prism_json_object_get(pair_value, "bg"));
        intent = prism_json_as_string(prism_json_object_get(pair_value, "intent"));
        ratios = prism_json_object_get(pair_value, "ratios");
        if (fg == NULL || bg == NULL || ratios == NULL ||
            ratios->type != PRISM_JSON_OBJECT) {
            set_error(errbuf, errbuf_size,
                      "%s: pair %zu needs string 'fg', 'bg' and object 'ratios'",
                      path, pair_index);
            rc = PRISM_ERR_BAD_VALUE;
            goto fail;
        }
        /* The first pair defines the theme set; later pairs must match it. */
        if (table->theme_count == 0) {
            if (ratios->as.object.count == 0 ||
                ratios->as.object.count > PRISM_MAX_THEMES) {
                set_error(errbuf, errbuf_size,
                          "%s: pair %zu has an invalid number of themes",
                          path, pair_index);
                rc = PRISM_ERR_BAD_VALUE;
                goto fail;
            }
            for (theme_index = 0; theme_index < ratios->as.object.count; theme_index++) {
                rc = copy_fixed(table->theme_names[theme_index],
                                PRISM_MAX_THEME_NAME,
                                ratios->as.object.members[theme_index].key,
                                "theme name", errbuf, errbuf_size);
                if (rc != PRISM_OK) {
                    goto fail;
                }
            }
            table->theme_count = ratios->as.object.count;
        } else if (ratios->as.object.count != table->theme_count) {
            set_error(errbuf, errbuf_size,
                      "%s: pair %zu has %zu themes, expected %zu",
                      path, pair_index, ratios->as.object.count, table->theme_count);
            rc = PRISM_ERR_BAD_VALUE;
            goto fail;
        }
        rc = grow_array((void **)&table->pairs, &table->capacity,
                        table->count + 1, sizeof(*table->pairs));
        if (rc != PRISM_OK) {
            goto fail;
        }
        pair = &table->pairs[table->count];
        memset(pair, 0, sizeof(*pair));
        rc = copy_fixed(pair->fg, sizeof(pair->fg), fg, "fg token",
                        errbuf, errbuf_size);
        if (rc != PRISM_OK) {
            goto fail;
        }
        rc = copy_fixed(pair->bg, sizeof(pair->bg), bg, "bg token",
                        errbuf, errbuf_size);
        if (rc != PRISM_OK) {
            goto fail;
        }
        if (intent != NULL) {
            rc = copy_fixed(pair->intent, sizeof(pair->intent), intent,
                            "intent", errbuf, errbuf_size);
            if (rc != PRISM_OK) {
                goto fail;
            }
        }
        for (theme_index = 0; theme_index < table->theme_count; theme_index++) {
            const prism_json_value *ratio_value = prism_json_object_get(
                ratios, table->theme_names[theme_index]);
            double ratio = 0.0;
            if (ratio_value == NULL) {
                set_error(errbuf, errbuf_size,
                          "%s: pair %zu is missing a ratio for theme '%s'",
                          path, pair_index, table->theme_names[theme_index]);
                rc = PRISM_ERR_BAD_VALUE;
                goto fail;
            }
            rc = prism_json_as_number(ratio_value, &ratio);
            if (rc != PRISM_OK) {
                set_error(errbuf, errbuf_size,
                          "%s: pair %zu ratio for theme '%s' must be a number",
                          path, pair_index, table->theme_names[theme_index]);
                rc = PRISM_ERR_BAD_VALUE;
                goto fail;
            }
            pair->expected[theme_index] = ratio;
        }
        table->count++;
    }
    prism_json_free(root);
    *out = table;
    return PRISM_OK;

fail:
    prism_table_free(table);
    prism_json_free(root);
    return rc;
}

void prism_table_free(prism_table *table) {
    if (table == NULL) {
        return;
    }
    free(table->pairs);
    free(table);
}

/* ------------------------------------------------------------------ */
/* Full-table check                                                    */
/* ------------------------------------------------------------------ */

int prism_check_table(const prism_colors *colors, const prism_table *table,
                      double tolerance, prism_check_report *report,
                      char *errbuf, size_t errbuf_size) {
    size_t pair_index = 0;
    size_t theme_index = 0;

    if (colors == NULL || table == NULL || report == NULL) {
        return PRISM_ERR_NULL;
    }
    memset(report, 0, sizeof(*report));
    report->worst_deviation = -1.0;

    for (pair_index = 0; pair_index < table->count; pair_index++) {
        const prism_pair *pair = &table->pairs[pair_index];
        for (theme_index = 0; theme_index < table->theme_count; theme_index++) {
            const char *theme_name = table->theme_names[theme_index];
            const char *fg_hex = NULL;
            const char *bg_hex = NULL;
            double computed = 0.0;
            double deviation = 0.0;
            prism_check_detail detail;
            int rc = 0;

            fg_hex = prism_lookup_color(colors, theme_name, pair->fg);
            if (fg_hex == NULL) {
                set_error(errbuf, errbuf_size,
                          "theme '%s' has no token '%s' (pair %zu fg)",
                          theme_name, pair->fg, pair_index);
                prism_check_report_free(report);
                return PRISM_ERR_NOT_FOUND;
            }
            bg_hex = prism_lookup_color(colors, theme_name, pair->bg);
            if (bg_hex == NULL) {
                set_error(errbuf, errbuf_size,
                          "theme '%s' has no token '%s' (pair %zu bg)",
                          theme_name, pair->bg, pair_index);
                prism_check_report_free(report);
                return PRISM_ERR_NOT_FOUND;
            }
            rc = prism_contrast_ratio_hex(fg_hex, bg_hex, &computed);
            if (rc != PRISM_OK) {
                set_error(errbuf, errbuf_size,
                          "invalid hex for pair %zu in theme '%s': %s",
                          pair_index, theme_name, prism_error_string(rc));
                prism_check_report_free(report);
                return rc;
            }
            deviation = fabs(computed - pair->expected[theme_index]);

            memset(&detail, 0, sizeof(detail));
            strcpy(detail.theme, theme_name);
            strcpy(detail.fg, pair->fg);
            strcpy(detail.bg, pair->bg);
            detail.computed = computed;
            detail.expected = pair->expected[theme_index];
            detail.deviation = deviation;
            detail.passes_aa = prism_passes_aa_normal(computed);
            detail.agrees = deviation <= tolerance;

            report->total++;
            if (detail.passes_aa) {
                report->passed_aa++;
            }
            if (detail.agrees) {
                report->agreed++;
            }
            if (deviation > report->worst_deviation) {
                report->worst_deviation = deviation;
                report->worst = detail;
            }
            if (!detail.passes_aa || !detail.agrees) {
                rc = grow_array((void **)&report->failures,
                                &report->failure_capacity,
                                report->failure_count + 1,
                                sizeof(*report->failures));
                if (rc != PRISM_OK) {
                    prism_check_report_free(report);
                    return rc;
                }
                report->failures[report->failure_count++] = detail;
            }
        }
    }
    if (report->total == 0) {
        report->worst_deviation = 0.0;
    }
    return PRISM_OK;
}

void prism_check_report_free(prism_check_report *report) {
    if (report == NULL) {
        return;
    }
    free(report->failures);
    report->failures = NULL;
    report->failure_count = 0;
    report->failure_capacity = 0;
}
