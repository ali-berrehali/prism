/*
 * prism/guard.h — Prism design-system contrast guardrail library.
 *
 * A small, dependency-free C11 library that enforces the real Prism
 * contrast policy on the real token values:
 *
 *   - WCAG 2.2 relative luminance and contrast ratio for #rrggbb
 *     colours, using the same formula as src/lib/contrast.ts
 *     (channel linearisation threshold 0.03928, exponent 2.4,
 *     weights 0.2126 / 0.7152 / 0.0722).
 *   - Strict hex parsing, including the 3-digit #rgb form.
 *   - Policy verdicts: AA normal text 4.5, AA large text 3.0, AAA 7.0.
 *   - A hand-written JSON reader (no external library) that can read
 *     data/resolved-colors.json and data/contrast-table.json.
 *   - A full-table check that recomputes every pair x theme ratio
 *     from the resolved colours and compares it against the expected
 *     ratio from the table file.
 *
 * Everything here is written from scratch for Prism. The only
 * external dependency is libm (pow).
 *
 * Copyright (c) 2026 Ali Berrehail. MIT License.
 */

#ifndef PRISM_GUARD_H
#define PRISM_GUARD_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ------------------------------------------------------------------ */
/* Error codes                                                         */
/* ------------------------------------------------------------------ */

/** Every public function that can fail returns one of these codes. */
typedef enum prism_error {
    PRISM_OK = 0,             /**< Success. */
    PRISM_ERR_NULL = 1,       /**< A required pointer argument was NULL. */
    PRISM_ERR_EMPTY = 2,      /**< Input string was empty. */
    PRISM_ERR_BAD_LENGTH = 3, /**< Hex string has the wrong length. */
    PRISM_ERR_BAD_CHAR = 4,   /**< Hex string contains a non-hex character. */
    PRISM_ERR_IO = 5,         /**< File could not be opened or read. */
    PRISM_ERR_JSON = 6,       /**< Input is not valid JSON (for this reader). */
    PRISM_ERR_NOT_FOUND = 7,  /**< Requested theme, token, or key is missing. */
    PRISM_ERR_NO_MEMORY = 8,  /**< Allocation failed. */
    PRISM_ERR_TOO_DEEP = 9,   /**< JSON nesting exceeds PRISM_JSON_MAX_DEPTH. */
    PRISM_ERR_OVERFLOW = 10,  /**< A fixed-size buffer would overflow. */
    PRISM_ERR_BAD_VALUE = 11, /**< A value has the wrong type or is invalid. */
    PRISM_ERR_TOO_MANY = 12   /**< More entries than the fixed capacity allows. */
} prism_error;

/** Human-readable description of an error code. Never returns NULL. */
const char *prism_error_string(int code);

/* ------------------------------------------------------------------ */
/* WCAG 2.2 luminance and contrast ratio                               */
/* ------------------------------------------------------------------ */

/** Linearise one sRGB channel value in [0, 1] (WCAG 2.2 formula). */
double prism_channel_linear(double value);

/**
 * Parse a hex colour into three 8-bit channels.
 *
 * Accepts "#rrggbb", "rrggbb", "#rgb" and "rgb". The 3-digit form
 * expands each nibble (so "#abc" is "#aabbcc"). Anything else is
 * rejected: empty input, a missing or extra digit, a second '#',
 * whitespace, or any non-hex character. On failure `rgb` is left
 * untouched and one of PRISM_ERR_NULL, PRISM_ERR_EMPTY,
 * PRISM_ERR_BAD_LENGTH or PRISM_ERR_BAD_CHAR is returned.
 */
int prism_parse_hex(const char *hex, uint8_t rgb[3]);

/**
 * Relative luminance of a colour given as three 8-bit channels.
 * Returns 0.0 for black and 1.0 for white.
 */
double prism_luminance_rgb(const uint8_t rgb[3]);

/** Relative luminance of a "#rrggbb" (or "#rgb") colour string. */
int prism_luminance_hex(const char *hex, double *out);

/**
 * Contrast ratio between two colours, in [1.0, 21.0].
 * 21.0 is black on white; 1.0 is a colour against itself.
 */
int prism_contrast_ratio_hex(const char *fg, const char *bg, double *out);

/** Contrast ratio between two already-parsed colours. */
double prism_contrast_ratio_rgb(const uint8_t fg[3], const uint8_t bg[3]);

/* ------------------------------------------------------------------ */
/* Policy verdicts                                                     */
/* ------------------------------------------------------------------ */

/** WCAG 2.2 AA threshold for normal text. */
#define PRISM_AA_NORMAL 4.5
/** WCAG 2.2 AA threshold for large text (18pt+, or 14pt+ bold). */
#define PRISM_AA_LARGE 3.0
/** WCAG 2.2 AAA threshold for normal text. */
#define PRISM_AAA_NORMAL 7.0
/** WCAG 2.2 AAA threshold for large text. */
#define PRISM_AAA_LARGE 4.5

/** Policy verdict for one contrast ratio. */
typedef enum prism_verdict {
    PRISM_VERDICT_FAIL = 0,      /**< Below AA large (3.0). */
    PRISM_VERDICT_AA_LARGE = 1,  /**< Passes AA large text only. */
    PRISM_VERDICT_AA_NORMAL = 2, /**< Passes AA normal text. */
    PRISM_VERDICT_AAA = 3        /**< Passes AAA normal text. */
} prism_verdict;

/** Verdict for a ratio: AAA >= 7.0, AA normal >= 4.5, AA large >= 3.0. */
prism_verdict prism_verdict_for(double ratio);

/** Short label for a verdict ("FAIL", "AA large", "AA", "AAA"). */
const char *prism_verdict_label(prism_verdict verdict);

/** Non-zero when the ratio passes AA for normal text. */
int prism_passes_aa_normal(double ratio);

/** Non-zero when the ratio passes AA for large text. */
int prism_passes_aa_large(double ratio);

/** Non-zero when the ratio passes AAA for normal text. */
int prism_passes_aaa_normal(double ratio);

/* ------------------------------------------------------------------ */
/* Hand-written JSON reader                                            */
/*                                                                     */
/* A small recursive-descent reader, written for this project. It     */
/* handles the JSON subset the Prism data files use: objects,          */
/* arrays, strings, numbers, true/false/null, nested to a bounded     */
/* depth. Limits, documented here and enforced by the parser:         */
/*   - String escapes: only \" and \\ are recognised. Any other       */
/*     escape (for example \n, \uXXXX) is a parse error. The Prism    */
/*     data files contain no escapes at all, so this is safe there.   */
/*   - Control characters inside strings are rejected.                */
/*   - Nesting deeper than PRISM_JSON_MAX_DEPTH is rejected.           */
/*   - Numbers are parsed with strtod and stored as double.           */
/*   - Duplicate object keys: the first occurrence wins on lookup.    */
/*   - Trailing characters after the top-level value are an error.    */
/* ------------------------------------------------------------------ */

/** Maximum JSON nesting depth accepted by the reader. */
#define PRISM_JSON_MAX_DEPTH 64

/** One JSON value. Owns the memory it points to; free with prism_json_free. */
typedef struct prism_json_value prism_json_value;

typedef enum prism_json_type {
    PRISM_JSON_NULL,
    PRISM_JSON_BOOL,
    PRISM_JSON_NUMBER,
    PRISM_JSON_STRING,
    PRISM_JSON_ARRAY,
    PRISM_JSON_OBJECT
} prism_json_type;

/** One object member: a key string and its value. */
typedef struct prism_json_member {
    char *key;
    prism_json_value *value;
} prism_json_member;

struct prism_json_value {
    prism_json_type type;
    union {
        int boolean;   /**< PRISM_JSON_BOOL: 0 or 1. */
        double number; /**< PRISM_JSON_NUMBER. */
        char *string;  /**< PRISM_JSON_STRING: NUL-terminated, owned. */
        struct {       /**< PRISM_JSON_ARRAY. */
            prism_json_value **items;
            size_t count;
            size_t capacity;
        } array;
        struct {       /**< PRISM_JSON_OBJECT. */
            prism_json_member *members;
            size_t count;
            size_t capacity;
        } object;
    } as;
};

/**
 * Parse a NUL-terminated JSON document.
 *
 * On success returns PRISM_OK and stores a freshly allocated tree in
 * *out (free it with prism_json_free). On failure returns
 * PRISM_ERR_JSON (or PRISM_ERR_TOO_DEEP / PRISM_ERR_NO_MEMORY) and,
 * when errbuf is non-NULL, writes a human-readable message there.
 */
int prism_json_parse(const char *text, prism_json_value **out,
                     char *errbuf, size_t errbuf_size);

/** Free a tree returned by prism_json_parse (NULL is safe). */
void prism_json_free(prism_json_value *value);

/** Type of a value (PRISM_JSON_NULL for a NULL pointer). */
prism_json_type prism_json_type_of(const prism_json_value *value);

/**
 * Look up a key in an object value. Returns NULL when the value is
 * not an object or the key is absent. The returned pointer is owned
 * by the tree; do not free it.
 */
const prism_json_value *prism_json_object_get(const prism_json_value *object,
                                              const char *key);

/** Item at index in an array value, or NULL when out of range / not an array. */
const prism_json_value *prism_json_array_get(const prism_json_value *array,
                                             size_t index);

/** String contents of a string value, or NULL when not a string. */
const char *prism_json_as_string(const prism_json_value *value);

/**
 * Number value of a number value. Returns PRISM_OK on success,
 * PRISM_ERR_BAD_VALUE when the value is not a number.
 */
int prism_json_as_number(const prism_json_value *value, double *out);

/* ------------------------------------------------------------------ */
/* Resolved colours: data/resolved-colors.json                         */
/*                                                                     */
/* Shape: { "<theme>": { "<css-var-name>": "#rrggbb", ... }, ... }     */
/* The shipped file has 3 themes x 74 tokens.                          */
/* ------------------------------------------------------------------ */

/** Maximum length of a theme name, token key, or hex value (with NUL). */
#define PRISM_MAX_THEME_NAME 32
#define PRISM_MAX_TOKEN_KEY 64
#define PRISM_MAX_HEX 8

/** One resolved token: CSS variable name (without "--") and hex value. */
typedef struct prism_color_entry {
    char key[PRISM_MAX_TOKEN_KEY];
    char hex[PRISM_MAX_HEX];
} prism_color_entry;

/** All resolved tokens for one theme. */
typedef struct prism_theme {
    char name[PRISM_MAX_THEME_NAME];
    prism_color_entry *entries;
    size_t count;
    size_t capacity;
} prism_theme;

/** All themes from a resolved-colours file. */
typedef struct prism_colors {
    prism_theme *themes;
    size_t count;
    size_t capacity;
} prism_colors;

/**
 * Load and validate a resolved-colours file.
 *
 * Every leaf value must be a string holding a valid hex colour;
 * anything else fails with PRISM_ERR_BAD_VALUE (or PRISM_ERR_JSON
 * for malformed input) and a message in errbuf. On success *out
 * holds freshly allocated data; free it with prism_colors_free.
 */
int prism_load_resolved_colors(const char *path, prism_colors **out,
                               char *errbuf, size_t errbuf_size);

/** Free a prism_colors structure (NULL is safe). */
void prism_colors_free(prism_colors *colors);

/** Find a theme by name, or NULL when absent. */
const prism_theme *prism_find_theme(const prism_colors *colors, const char *name);

/**
 * Look up one token's hex value in a theme.
 * Returns NULL when the theme or the token is missing.
 */
const char *prism_lookup_color(const prism_colors *colors,
                               const char *theme, const char *key);

/* ------------------------------------------------------------------ */
/* Contrast table: data/contrast-table.json                            */
/*                                                                     */
/* Shape: { "pairs": [ { "fg", "bg", "intent",                        */
/*                       "ratios": { "<theme>": <number>, ... } }, ... ] } */
/* The shipped file has 34 pairs x 3 themes.                           */
/* ------------------------------------------------------------------ */

/** Maximum number of themes a table may carry. */
#define PRISM_MAX_THEMES 8
/** Maximum length of a pair intent string (with NUL). */
#define PRISM_MAX_INTENT 256

/** One text-on-fill pair with its expected ratio per theme. */
typedef struct prism_pair {
    char fg[PRISM_MAX_TOKEN_KEY];
    char bg[PRISM_MAX_TOKEN_KEY];
    char intent[PRISM_MAX_INTENT];
    double expected[PRISM_MAX_THEMES];
} prism_pair;

/** A parsed contrast table. */
typedef struct prism_table {
    char theme_names[PRISM_MAX_THEMES][PRISM_MAX_THEME_NAME];
    size_t theme_count;
    prism_pair *pairs;
    size_t count;
    size_t capacity;
} prism_table;

/**
 * Load a contrast-table file. The theme set is taken from the first
 * pair's "ratios" object; every later pair must carry exactly the
 * same themes or loading fails. On success *out holds freshly
 * allocated data; free it with prism_table_free.
 */
int prism_load_contrast_table(const char *path, prism_table **out,
                              char *errbuf, size_t errbuf_size);

/** Free a prism_table structure (NULL is safe). */
void prism_table_free(prism_table *table);

/* ------------------------------------------------------------------ */
/* Full-table check                                                    */
/*                                                                     */
/* Recomputes every pair x theme ratio from the resolved colours and   */
/* compares it with the expected ratio from the table file. A check    */
/* passes when the recomputed ratio meets AA normal text (4.5) AND     */
/* agrees with the expected ratio within the given tolerance.          */
/* ------------------------------------------------------------------ */

/** Outcome of one pair x theme check. */
typedef struct prism_check_detail {
    char theme[PRISM_MAX_THEME_NAME];
    char fg[PRISM_MAX_TOKEN_KEY];
    char bg[PRISM_MAX_TOKEN_KEY];
    double computed;
    double expected;
    double deviation; /**< |computed - expected|. */
    int passes_aa;    /**< computed >= PRISM_AA_NORMAL. */
    int agrees;       /**< deviation <= tolerance. */
} prism_check_detail;

/** Outcome of a whole-table check. */
typedef struct prism_check_report {
    size_t total;           /**< pair x theme checks run. */
    size_t passed_aa;       /**< checks meeting AA normal text. */
    size_t agreed;          /**< checks agreeing with the table file. */
    double worst_deviation; /**< Largest |computed - expected| seen. */
    prism_check_detail worst; /**< The check with the worst deviation. */
    prism_check_detail *failures; /**< Checks failing AA or agreement. */
    size_t failure_count;
    size_t failure_capacity;
} prism_check_report;

/**
 * Run the full-table check.
 *
 * Returns PRISM_OK and fills `report` (owned storage; free the
 * failures array with prism_check_report_free), or an error code
 * when a theme or token named by the table is missing from the
 * colours (message in errbuf). `tolerance` is the maximum accepted
 * |computed - expected| deviation; the shipped table agrees within
 * 0.01 because its ratios are rounded to 4 decimal places.
 */
int prism_check_table(const prism_colors *colors, const prism_table *table,
                      double tolerance, prism_check_report *report,
                      char *errbuf, size_t errbuf_size);

/** Free storage owned by a report (the struct itself is caller-owned). */
void prism_check_report_free(prism_check_report *report);

#ifdef __cplusplus
}
#endif

#endif /* PRISM_GUARD_H */
