/*
 * test_guard.c — tests for the Prism contrast guardrail library.
 *
 * Assert-based harness, run with `make test` from the c/ directory.
 * Coverage:
 *   - Known luminance values (black 0.0, white 1.0, mid-grey).
 *   - Known contrast ratios (black/white 21.0, same colour 1.0,
 *     the spot check from the shipped table: text-default on
 *     surface-default in the light theme, 17.8525).
 *   - 3-digit hex equivalence (#fff == #ffffff, #abc == #aabbcc).
 *   - Bad-hex rejection (empty, wrong length, non-hex characters,
 *     NULL, double '#', whitespace).
 *   - Policy verdicts at the AA / AAA boundaries.
 *   - JSON reader correctness on small fixtures, including its
 *     documented escape limit and trailing-garbage rejection.
 *   - The full-table agreement check against the real
 *     data/contrast-table.json: 102 checks, all pass AA, worst
 *     deviation below 0.01, plus a negative control that proves the
 *     comparison itself catches a wrong expected ratio.
 *
 * The data files are found at ../data/... when run from c/ (the
 * `make test` working directory) and at data/... when run from the
 * repository root.
 *
 * Copyright (c) 2026 Ali Berrehail. MIT License.
 */

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "prism/guard.h"

static int tests_run = 0;
static int tests_failed = 0;

#define CHECK(condition, ...)                                                  \
    do {                                                                       \
        tests_run++;                                                           \
        if (!(condition)) {                                                    \
            tests_failed++;                                                    \
            printf("FAIL %s:%d: ", __FILE__, __LINE__);                        \
            printf(__VA_ARGS__);                                               \
            putchar('\n');                                                     \
        }                                                                      \
    } while (0)

#define CHECK_NEAR(actual, expected, tolerance)                                \
    CHECK(fabs((actual) - (expected)) <= (tolerance),                          \
          "%s is %.6f, expected %.6f (tolerance %.6f)", #actual,               \
          (actual), (expected), (tolerance))

/* ------------------------------------------------------------------ */
/* Luminance and contrast ratio                                        */
/* ------------------------------------------------------------------ */

static void test_luminance(void) {
    double lum = 0.0;
    int rc = 0;

    rc = prism_luminance_hex("#000000", &lum);
    CHECK(rc == PRISM_OK, "black luminance rc is %d (%s)", rc,
          prism_error_string(rc));
    CHECK_NEAR(lum, 0.0, 1e-12);

    rc = prism_luminance_hex("#ffffff", &lum);
    CHECK(rc == PRISM_OK, "white luminance rc is %d", rc);
    CHECK_NEAR(lum, 1.0, 1e-12);

    /* Mid-grey #808080: linear channel is ((128/255 + 0.055) / 1.055)^2.4. */
    rc = prism_luminance_hex("#808080", &lum);
    CHECK(rc == PRISM_OK, "grey luminance rc is %d", rc);
    CHECK_NEAR(lum, 0.215860500, 1e-6);

    /* Pure primaries use the WCAG weights directly. */
    rc = prism_luminance_hex("#ff0000", &lum);
    CHECK_NEAR(lum, 0.2126, 1e-12);
    rc = prism_luminance_hex("#00ff00", &lum);
    CHECK_NEAR(lum, 0.7152, 1e-12);
    rc = prism_luminance_hex("#0000ff", &lum);
    CHECK_NEAR(lum, 0.0722, 1e-12);

    /* The linearisation threshold: 0.03928 * 255 is ~10.02, so #0a0a0a
       sits just below it and #0b0b0b just above it; both must stay
       continuous (no jump at the branch). */
    {
        double low = 0.0;
        double high = 0.0;
        prism_luminance_hex("#0a0a0a", &low);
        prism_luminance_hex("#0b0b0b", &high);
        CHECK(high > low, "luminance must rise across the threshold");
        CHECK(high - low < 0.01, "no jump at the linearisation threshold");
    }
}

static void test_contrast_ratio(void) {
    double ratio = 0.0;
    int rc = 0;

    rc = prism_contrast_ratio_hex("#000000", "#ffffff", &ratio);
    CHECK(rc == PRISM_OK, "black/white rc is %d", rc);
    CHECK_NEAR(ratio, 21.0, 1e-9);

    /* Order does not matter: the lighter luminance always goes on top. */
    rc = prism_contrast_ratio_hex("#ffffff", "#000000", &ratio);
    CHECK_NEAR(ratio, 21.0, 1e-9);

    rc = prism_contrast_ratio_hex("#123456", "#123456", &ratio);
    CHECK_NEAR(ratio, 1.0, 1e-12);

    /* Spot check from the shipped table: light theme, body text on
       the default surface. This pins the C port to the TypeScript
       implementation (src/lib/contrast.ts) to 4 decimal places. */
    rc = prism_contrast_ratio_hex("#0f172a", "#ffffff", &ratio);
    CHECK(rc == PRISM_OK, "spot-check rc is %d", rc);
    CHECK_NEAR(ratio, 17.8525, 0.0001);
}

/* ------------------------------------------------------------------ */
/* Hex parsing                                                         */
/* ------------------------------------------------------------------ */

static void test_hex_parsing(void) {
    uint8_t rgb[3] = {0, 0, 0};
    int rc = 0;

    rc = prism_parse_hex("#ff0000", rgb);
    CHECK(rc == PRISM_OK && rgb[0] == 255 && rgb[1] == 0 && rgb[2] == 0,
          "#ff0000 parses to (255, 0, 0)");

    rc = prism_parse_hex("00ff00", rgb);
    CHECK(rc == PRISM_OK && rgb[0] == 0 && rgb[1] == 255 && rgb[2] == 0,
          "leading '#' is optional");

    rc = prism_parse_hex("#ABCDEF", rgb);
    CHECK(rc == PRISM_OK && rgb[0] == 0xAB && rgb[1] == 0xCD && rgb[2] == 0xEF,
          "uppercase hex digits parse");

    /* 3-digit form expands each nibble. */
    rc = prism_parse_hex("#fff", rgb);
    CHECK(rc == PRISM_OK && rgb[0] == 255 && rgb[1] == 255 && rgb[2] == 255,
          "#fff expands to white");
    rc = prism_parse_hex("#abc", rgb);
    CHECK(rc == PRISM_OK && rgb[0] == 0xAA && rgb[1] == 0xBB && rgb[2] == 0xCC,
          "#abc expands to #aabbcc");
    rc = prism_parse_hex("#000", rgb);
    CHECK(rc == PRISM_OK && rgb[0] == 0 && rgb[1] == 0 && rgb[2] == 0,
          "#000 expands to black");

    /* 3-digit and 6-digit forms of the same colour must agree. */
    {
        double short_ratio = 0.0;
        double long_ratio = 0.0;
        prism_contrast_ratio_hex("#abc", "#000", &short_ratio);
        prism_contrast_ratio_hex("#aabbcc", "#000000", &long_ratio);
        CHECK_NEAR(short_ratio, long_ratio, 1e-12);
    }
}

static void test_hex_rejection(void) {
    uint8_t rgb[3] = {9, 9, 9};
    int rc = 0;

    /* A failed parse must leave the output untouched. */
    rc = prism_parse_hex("#zzzzzz", rgb);
    CHECK(rc == PRISM_ERR_BAD_CHAR, "#zzzzzz gives BAD_CHAR, got %d", rc);
    CHECK(rgb[0] == 9 && rgb[1] == 9 && rgb[2] == 9,
          "failed parse leaves rgb untouched");

    CHECK(prism_parse_hex("", rgb) == PRISM_ERR_EMPTY, "empty string rejected");
    CHECK(prism_parse_hex("#", rgb) == PRISM_ERR_BAD_LENGTH, "'#' rejected");
    CHECK(prism_parse_hex("#12", rgb) == PRISM_ERR_BAD_LENGTH,
          "2 digits rejected");
    CHECK(prism_parse_hex("#1234", rgb) == PRISM_ERR_BAD_LENGTH,
          "4 digits rejected");
    CHECK(prism_parse_hex("#12345", rgb) == PRISM_ERR_BAD_LENGTH,
          "5 digits rejected");
    CHECK(prism_parse_hex("#1234567", rgb) == PRISM_ERR_BAD_LENGTH,
          "7 digits rejected");
    CHECK(prism_parse_hex("#12g456", rgb) == PRISM_ERR_BAD_CHAR,
          "'g' rejected");
    CHECK(prism_parse_hex("#12345 ", rgb) == PRISM_ERR_BAD_CHAR,
          "trailing space rejected");
    CHECK(prism_parse_hex(" #123456", rgb) == PRISM_ERR_BAD_LENGTH,
          "leading space makes the length wrong");
    CHECK(prism_parse_hex("##123456", rgb) == PRISM_ERR_BAD_LENGTH,
          "double '#' rejected");
    CHECK(prism_parse_hex("red", rgb) == PRISM_ERR_BAD_CHAR,
          "colour name rejected");
    CHECK(prism_parse_hex(NULL, rgb) == PRISM_ERR_NULL, "NULL input rejected");
    CHECK(prism_parse_hex("#123456", NULL) == PRISM_ERR_NULL,
          "NULL output rejected");

    /* Bad colours must also fail the ratio entry points. */
    {
        double ratio = 0.0;
        CHECK(prism_contrast_ratio_hex("#12345", "#ffffff", &ratio) ==
                  PRISM_ERR_BAD_LENGTH,
              "ratio rejects a short foreground");
        CHECK(prism_contrast_ratio_hex("#ffffff", "xyz", &ratio) ==
                  PRISM_ERR_BAD_CHAR,
              "ratio rejects a non-hex background");
        CHECK(prism_luminance_hex(NULL, &ratio) == PRISM_ERR_NULL,
              "luminance rejects NULL");
    }
}

/* ------------------------------------------------------------------ */
/* Policy verdicts                                                     */
/* ------------------------------------------------------------------ */

static void test_verdicts(void) {
    CHECK(prism_verdict_for(21.0) == PRISM_VERDICT_AAA, "21.0 is AAA");
    CHECK(prism_verdict_for(7.0) == PRISM_VERDICT_AAA, "7.0 is AAA");
    CHECK(prism_verdict_for(6.9999) == PRISM_VERDICT_AA_NORMAL,
          "just below 7.0 is AA, not AAA");
    CHECK(prism_verdict_for(4.5) == PRISM_VERDICT_AA_NORMAL, "4.5 is AA");
    CHECK(prism_verdict_for(4.4999) == PRISM_VERDICT_AA_LARGE,
          "just below 4.5 is AA large only");
    CHECK(prism_verdict_for(3.0) == PRISM_VERDICT_AA_LARGE, "3.0 is AA large");
    CHECK(prism_verdict_for(2.9999) == PRISM_VERDICT_FAIL,
          "just below 3.0 fails");
    CHECK(prism_verdict_for(1.0) == PRISM_VERDICT_FAIL, "1.0 fails");

    CHECK(prism_passes_aa_normal(4.5) != 0, "4.5 passes AA normal");
    CHECK(prism_passes_aa_normal(4.49) == 0, "4.49 fails AA normal");
    CHECK(prism_passes_aa_large(3.0) != 0, "3.0 passes AA large");
    CHECK(prism_passes_aaa_normal(7.0) != 0, "7.0 passes AAA");
    CHECK(prism_passes_aaa_normal(6.99) == 0, "6.99 fails AAA");

    CHECK(strcmp(prism_verdict_label(PRISM_VERDICT_AAA), "AAA") == 0,
          "AAA label");
    CHECK(strcmp(prism_verdict_label(PRISM_VERDICT_AA_NORMAL), "AA") == 0,
          "AA label");
    CHECK(strcmp(prism_verdict_label(PRISM_VERDICT_FAIL), "FAIL") == 0,
          "FAIL label");

    CHECK(strcmp(prism_error_string(PRISM_OK), "ok") == 0, "ok string");
    CHECK(prism_error_string(999) != NULL, "unknown code still has a string");
}

/* ------------------------------------------------------------------ */
/* JSON reader                                                         */
/* ------------------------------------------------------------------ */

static void test_json_reader(void) {
    prism_json_value *root = NULL;
    char errbuf[256];
    int rc = 0;

    /* Object with every value type, nested arrays and objects. */
    rc = prism_json_parse(
        "{\"name\": \"prism\", \"version\": 0.3, \"stable\": true, "
        "\"retired\": false, \"nothing\": null, "
        "\"themes\": [\"light\", \"dark\"], "
        "\"nested\": {\"a\": [1, 2.5, -3]}}",
        &root, errbuf, sizeof(errbuf));
    CHECK(rc == PRISM_OK, "fixture parses: %s", rc == PRISM_OK ? "ok" : errbuf);
    if (rc == PRISM_OK) {
        const prism_json_value *themes = NULL;
        const prism_json_value *nested = NULL;
        const prism_json_value *a = NULL;
        double number = 0.0;

        CHECK(prism_json_type_of(root) == PRISM_JSON_OBJECT, "root is object");
        CHECK(strcmp(prism_json_as_string(
                         prism_json_object_get(root, "name")),
                     "prism") == 0,
              "string member reads back");
        CHECK(prism_json_as_number(prism_json_object_get(root, "version"),
                                   &number) == PRISM_OK &&
                  fabs(number - 0.3) < 1e-12,
              "number member reads back");
        CHECK(prism_json_object_get(root, "stable")->as.boolean == 1,
              "true reads back");
        CHECK(prism_json_object_get(root, "retired")->as.boolean == 0,
              "false reads back");
        CHECK(prism_json_type_of(prism_json_object_get(root, "nothing")) ==
                  PRISM_JSON_NULL,
              "null reads back");
        CHECK(prism_json_object_get(root, "missing") == NULL,
              "missing key returns NULL");
        CHECK(prism_json_as_string(prism_json_object_get(root, "version")) ==
                  NULL,
              "a number is not a string");
        CHECK(prism_json_as_number(prism_json_object_get(root, "name"),
                                   &number) == PRISM_ERR_BAD_VALUE,
              "a string is not a number");

        themes = prism_json_object_get(root, "themes");
        CHECK(prism_json_type_of(themes) == PRISM_JSON_ARRAY,
              "array member reads back");
        CHECK(strcmp(prism_json_as_string(prism_json_array_get(themes, 1)),
                     "dark") == 0,
              "array index 1 is dark");
        CHECK(prism_json_array_get(themes, 2) == NULL,
              "array out of range returns NULL");

        nested = prism_json_object_get(root, "nested");
        a = prism_json_object_get(nested, "a");
        CHECK(prism_json_as_number(prism_json_array_get(a, 1), &number) ==
                      PRISM_OK &&
                  fabs(number - 2.5) < 1e-12,
              "nested array number reads back");
        CHECK(prism_json_as_number(prism_json_array_get(a, 2), &number) ==
                      PRISM_OK &&
                  fabs(number - (-3.0)) < 1e-12,
              "negative number reads back");
        prism_json_free(root);
        root = NULL;
    }

    /* Empty object and array. */
    rc = prism_json_parse("{\"empty\": {}, \"list\": []}", &root, errbuf,
                          sizeof(errbuf));
    CHECK(rc == PRISM_OK, "empty containers parse");
    if (rc == PRISM_OK) {
        CHECK(prism_json_type_of(prism_json_object_get(root, "empty")) ==
                  PRISM_JSON_OBJECT,
              "empty object type");
        CHECK(prism_json_type_of(prism_json_object_get(root, "list")) ==
                  PRISM_JSON_ARRAY,
              "empty array type");
        prism_json_free(root);
        root = NULL;
    }

    /* The two escapes the reader supports. */
    rc = prism_json_parse("{\"q\": \"a\\\"b\\\\c\"}", &root, errbuf,
                          sizeof(errbuf));
    CHECK(rc == PRISM_OK, "supported escapes parse");
    if (rc == PRISM_OK) {
        CHECK(strcmp(prism_json_as_string(prism_json_object_get(root, "q")),
                     "a\"b\\c") == 0,
              "escapes decode to the right characters");
        prism_json_free(root);
        root = NULL;
    }

    /* Documented limits: other escapes are rejected. */
    rc = prism_json_parse("{\"q\": \"a\\nb\"}", &root, errbuf, sizeof(errbuf));
    CHECK(rc == PRISM_ERR_JSON, "\\n escape is rejected");
    rc = prism_json_parse("{\"q\": \"a\\u0041b\"}", &root, errbuf,
                          sizeof(errbuf));
    CHECK(rc == PRISM_ERR_JSON, "\\u escape is rejected");

    /* Malformed input is rejected, with a message. */
    rc = prism_json_parse("{\"a\": 1", &root, errbuf, sizeof(errbuf));
    CHECK(rc == PRISM_ERR_JSON, "unterminated object rejected");
    rc = prism_json_parse("[1, 2,]", &root, errbuf, sizeof(errbuf));
    CHECK(rc == PRISM_ERR_JSON, "trailing comma rejected");
    rc = prism_json_parse("{\"a\": 1} extra", &root, errbuf, sizeof(errbuf));
    CHECK(rc == PRISM_ERR_JSON, "trailing characters rejected");
    rc = prism_json_parse("", &root, errbuf, sizeof(errbuf));
    CHECK(rc == PRISM_ERR_JSON, "empty document rejected");
    rc = prism_json_parse("{a: 1}", &root, errbuf, sizeof(errbuf));
    CHECK(rc == PRISM_ERR_JSON, "unquoted key rejected");
    rc = prism_json_parse("tru", &root, errbuf, sizeof(errbuf));
    CHECK(rc == PRISM_ERR_JSON, "truncated literal rejected");
    CHECK(errbuf[0] != '\0', "parse errors carry a message");
    CHECK(prism_json_parse(NULL, &root, errbuf, sizeof(errbuf)) ==
              PRISM_ERR_NULL,
          "NULL document rejected");
    CHECK(prism_json_parse("{}", NULL, errbuf, sizeof(errbuf)) ==
              PRISM_ERR_NULL,
          "NULL output rejected");

    /* Freeing NULL is safe. */
    prism_json_free(NULL);
}

/* ------------------------------------------------------------------ */
/* Real data files and the full-table check                            */
/* ------------------------------------------------------------------ */

/** Colours / table path: try c/../data first, then data/ (repo root). */
static const char *data_path(const char *relative, char *buffer, size_t size) {
    FILE *probe = NULL;
    snprintf(buffer, size, "../%s", relative);
    probe = fopen(buffer, "rb");
    if (probe != NULL) {
        fclose(probe);
        return buffer;
    }
    snprintf(buffer, size, "%s", relative);
    return buffer;
}

static void test_real_data(void) {
    char colors_path[512];
    char table_path[512];
    char errbuf[512];
    prism_colors *colors = NULL;
    prism_table *table = NULL;
    prism_check_report report;
    int rc = 0;

    data_path("data/resolved-colors.json", colors_path, sizeof(colors_path));
    data_path("data/contrast-table.json", table_path, sizeof(table_path));

    rc = prism_load_resolved_colors(colors_path, &colors, errbuf,
                                    sizeof(errbuf));
    CHECK(rc == PRISM_OK, "resolved colours load: %s",
          rc == PRISM_OK ? "ok" : errbuf);
    if (rc != PRISM_OK) {
        return;
    }
    CHECK(colors->count == 3, "3 themes loaded, got %zu", colors->count);
    {
        const prism_theme *light = prism_find_theme(colors, "light");
        const prism_theme *dark = prism_find_theme(colors, "dark");
        const prism_theme *sunset = prism_find_theme(colors, "sunset");
        CHECK(light != NULL && dark != NULL && sunset != NULL,
              "light, dark and sunset themes all present");
        if (light != NULL) {
            CHECK(light->count == 74, "74 tokens in light, got %zu",
                  light->count);
        }
        if (dark != NULL) {
            CHECK(dark->count == 74, "74 tokens in dark, got %zu",
                  dark->count);
        }
        if (sunset != NULL) {
            CHECK(sunset->count == 74, "74 tokens in sunset, got %zu",
                  sunset->count);
        }
        CHECK(strcmp(prism_lookup_color(colors, "light",
                                        "color-text-default"),
                     "#0f172a") == 0,
              "light text-default resolves to #0f172a");
        CHECK(strcmp(prism_lookup_color(colors, "light",
                                        "color-surface-default"),
                     "#ffffff") == 0,
              "light surface-default resolves to #ffffff");
        CHECK(prism_lookup_color(colors, "light", "color-no-such-token") ==
                  NULL,
              "unknown token returns NULL");
        CHECK(prism_lookup_color(colors, "no-such-theme",
                                 "color-text-default") == NULL,
              "unknown theme returns NULL");
        CHECK(prism_find_theme(colors, "no-such-theme") == NULL,
              "unknown theme lookup returns NULL");
    }

    rc = prism_load_contrast_table(table_path, &table, errbuf, sizeof(errbuf));
    CHECK(rc == PRISM_OK, "contrast table loads: %s",
          rc == PRISM_OK ? "ok" : errbuf);
    if (rc != PRISM_OK) {
        prism_colors_free(colors);
        return;
    }
    CHECK(table->count == 34, "34 pairs loaded, got %zu", table->count);
    CHECK(table->theme_count == 3, "3 themes in table, got %zu",
          table->theme_count);
    CHECK(strcmp(table->pairs[0].fg, "color-text-default") == 0 &&
              strcmp(table->pairs[0].bg, "color-surface-default") == 0,
          "first pair is text-default on surface-default");
    CHECK(fabs(table->pairs[0].expected[0] - 17.8525) < 1e-9,
          "first pair light expected ratio is 17.8525");

    rc = prism_check_table(colors, table, 0.01, &report, errbuf,
                           sizeof(errbuf));
    CHECK(rc == PRISM_OK, "full-table check runs: %s",
          rc == PRISM_OK ? "ok" : errbuf);
    if (rc == PRISM_OK) {
        CHECK(report.total == 102, "102 checks run, got %zu", report.total);
        CHECK(report.passed_aa == 102, "102/102 pass AA, got %zu",
              report.passed_aa);
        CHECK(report.agreed == 102, "102/102 agree with the table, got %zu",
              report.agreed);
        CHECK(report.failure_count == 0, "no failures, got %zu",
              report.failure_count);
        CHECK(report.worst_deviation < 0.01,
              "worst deviation %.6f is below 0.01", report.worst_deviation);
        printf("  (full-table check: worst deviation %.6f on %s %s/%s)\n",
               report.worst_deviation, report.worst.theme, report.worst.fg,
               report.worst.bg);
        prism_check_report_free(&report);

        /* Negative control: corrupt one expected ratio and prove the
           comparison catches it (the check itself must not be a
           rubber stamp). */
        table->pairs[0].expected[0] = 1.0;
        rc = prism_check_table(colors, table, 0.01, &report, errbuf,
                               sizeof(errbuf));
        CHECK(rc == PRISM_OK, "check with corrupted expectation still runs");
        if (rc == PRISM_OK) {
            CHECK(report.agreed == 101,
                  "corrupted expectation drops agreement to 101, got %zu",
                  report.agreed);
            CHECK(report.failure_count == 1,
                  "exactly one failure reported, got %zu",
                  report.failure_count);
            CHECK(report.worst_deviation > 16.0,
                  "worst deviation jumps to %.4f with the corruption",
                  report.worst_deviation);
            prism_check_report_free(&report);
        }
        table->pairs[0].expected[0] = 17.8525;
    }

    prism_table_free(table);
    prism_colors_free(colors);

    /* Missing files fail cleanly instead of crashing. */
    rc = prism_load_resolved_colors("no-such-file.json", &colors, errbuf,
                                    sizeof(errbuf));
    CHECK(rc == PRISM_ERR_IO, "missing colours file gives IO error");
    rc = prism_load_contrast_table("no-such-file.json", &table, errbuf,
                                   sizeof(errbuf));
    CHECK(rc == PRISM_ERR_IO, "missing table file gives IO error");
}

int main(void) {
    test_luminance();
    test_contrast_ratio();
    test_hex_parsing();
    test_hex_rejection();
    test_verdicts();
    test_json_reader();
    test_real_data();

    printf("%d tests, %d failed\n", tests_run, tests_failed);
    if (tests_failed == 0) {
        printf("All tests passed.\n");
        return EXIT_SUCCESS;
    }
    printf("TESTS FAILED.\n");
    return EXIT_FAILURE;
}
