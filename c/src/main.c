/*
 * prism-guard — command-line guardrail for the Prism design system.
 *
 * Enforces the real WCAG 2.2 AA contrast policy on the real token
 * values from data/resolved-colors.json, and cross-checks the
 * recomputed ratios against data/contrast-table.json:
 *
 *   prism-guard check [--colors <path>] [--table <path>]
 *       Exit 0 only when every pair x theme check passes AA normal
 *       text (4.5) and agrees with the table file within 0.01.
 *       Failing pairs are printed with theme, computed ratio,
 *       expected ratio, and threshold.
 *
 *   prism-guard ratio <fg-hex> <bg-hex>
 *       Print the contrast ratio and the AA / AAA verdicts for one pair.
 *
 *   prism-guard theme <name> [--colors <path>]
 *       List the resolved colours of one theme.
 *
 *   prism-guard help
 *       Print usage.
 *
 * Default data paths are relative to the current directory
 * (data/resolved-colors.json and data/contrast-table.json, as run
 * from the repository root). When a default path does not exist, the
 * tool also tries ../data/..., so it works from the c/ directory too.
 * Explicit --colors / --table paths are used exactly as given.
 *
 * Copyright (c) 2026 Ali Berrehail. MIT License.
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "prism/guard.h"

#define DEFAULT_COLORS_PATH "data/resolved-colors.json"
#define DEFAULT_TABLE_PATH "data/contrast-table.json"
#define AGREEMENT_TOLERANCE 0.01

static void print_usage(FILE *out) {
    fprintf(out,
            "prism-guard — Prism contrast guardrail\n"
            "\n"
            "Usage:\n"
            "  prism-guard check [--colors <path>] [--table <path>]\n"
            "      Check every contrast pair in every theme against AA (4.5)\n"
            "      and against the expected ratios in the table file.\n"
            "      Exits 0 only when all checks pass.\n"
            "  prism-guard ratio <fg-hex> <bg-hex>\n"
            "      Print the contrast ratio and AA / AAA verdicts for one pair.\n"
            "  prism-guard theme <name> [--colors <path>]\n"
            "      List the resolved colours of one theme.\n"
            "  prism-guard help\n"
            "      Print this usage text.\n"
            "\n"
            "Defaults: --colors %s, --table %s\n"
            "Policy: AA normal text %.1f, AA large text %.1f, AAA %.1f.\n",
            DEFAULT_COLORS_PATH, DEFAULT_TABLE_PATH,
            PRISM_AA_NORMAL, PRISM_AA_LARGE, PRISM_AAA_NORMAL);
}

/**
 * Resolve a data path: use the path as given when it exists; when the
 * caller passed a default path that does not exist, also try the same
 * path prefixed with "../" (running from the c/ directory).
 * Returns a malloc'd string the caller frees, or NULL on failure.
 */
static char *resolve_data_path(const char *path, int is_default) {
    FILE *probe = NULL;
    char *resolved = NULL;

    probe = fopen(path, "rb");
    if (probe != NULL) {
        fclose(probe);
        resolved = malloc(strlen(path) + 1);
        if (resolved != NULL) {
            strcpy(resolved, path);
        }
        return resolved;
    }
    if (is_default) {
        const char *prefix = "../";
        size_t len = strlen(prefix) + strlen(path) + 1;
        resolved = malloc(len);
        if (resolved == NULL) {
            return NULL;
        }
        strcpy(resolved, prefix);
        strcat(resolved, path);
        probe = fopen(resolved, "rb");
        if (probe != NULL) {
            fclose(probe);
            return resolved;
        }
        free(resolved);
    }
    return NULL;
}

static int load_colors_or_die(const char *path, int is_default,
                              prism_colors **out) {
    char *resolved = resolve_data_path(path, is_default);
    char errbuf[512];
    int rc = 0;

    if (resolved == NULL) {
        fprintf(stderr, "prism-guard: cannot find colours file: %s\n", path);
        if (is_default) {
            fprintf(stderr,
                    "prism-guard: run from the repository root, or pass "
                    "--colors <path>\n");
        }
        return PRISM_ERR_IO;
    }
    rc = prism_load_resolved_colors(resolved, out, errbuf, sizeof(errbuf));
    if (rc != PRISM_OK) {
        fprintf(stderr, "prism-guard: %s: %s\n", resolved, errbuf);
    }
    free(resolved);
    return rc;
}

static int load_table_or_die(const char *path, int is_default,
                             prism_table **out) {
    char *resolved = resolve_data_path(path, is_default);
    char errbuf[512];
    int rc = 0;

    if (resolved == NULL) {
        fprintf(stderr, "prism-guard: cannot find table file: %s\n", path);
        if (is_default) {
            fprintf(stderr,
                    "prism-guard: run from the repository root, or pass "
                    "--table <path>\n");
        }
        return PRISM_ERR_IO;
    }
    rc = prism_load_contrast_table(resolved, out, errbuf, sizeof(errbuf));
    if (rc != PRISM_OK) {
        fprintf(stderr, "prism-guard: %s: %s\n", resolved, errbuf);
    }
    free(resolved);
    return rc;
}

/** Parse --colors / --table options after the subcommand. */
static int parse_paths(int argc, char **argv, int start,
                       const char **colors_path, const char **table_path,
                       int *colors_default, int *table_default) {
    int i = 0;
    for (i = start; i < argc; i++) {
        if (strcmp(argv[i], "--colors") == 0) {
            if (i + 1 >= argc) {
                fprintf(stderr, "prism-guard: --colors needs a path\n");
                return 1;
            }
            *colors_path = argv[++i];
            *colors_default = 0;
        } else if (strcmp(argv[i], "--table") == 0) {
            if (i + 1 >= argc) {
                fprintf(stderr, "prism-guard: --table needs a path\n");
                return 1;
            }
            *table_path = argv[++i];
            *table_default = 0;
        } else {
            fprintf(stderr, "prism-guard: unexpected argument: %s\n", argv[i]);
            return 1;
        }
    }
    return 0;
}

static int cmd_check(int argc, char **argv) {
    const char *colors_path = DEFAULT_COLORS_PATH;
    const char *table_path = DEFAULT_TABLE_PATH;
    int colors_default = 1;
    int table_default = 1;
    prism_colors *colors = NULL;
    prism_table *table = NULL;
    prism_check_report report;
    char errbuf[512];
    int rc = 0;
    int exit_code = 0;
    size_t i = 0;

    if (parse_paths(argc, argv, 2, &colors_path, &table_path,
                    &colors_default, &table_default) != 0) {
        return 2;
    }
    rc = load_colors_or_die(colors_path, colors_default, &colors);
    if (rc != PRISM_OK) {
        return 1;
    }
    rc = load_table_or_die(table_path, table_default, &table);
    if (rc != PRISM_OK) {
        prism_colors_free(colors);
        return 1;
    }

    rc = prism_check_table(colors, table, AGREEMENT_TOLERANCE, &report,
                           errbuf, sizeof(errbuf));
    if (rc != PRISM_OK) {
        fprintf(stderr, "prism-guard: check failed: %s\n", errbuf);
        prism_table_free(table);
        prism_colors_free(colors);
        return 1;
    }

    for (i = 0; i < report.failure_count; i++) {
        const prism_check_detail *detail = &report.failures[i];
        printf("FAIL %-7s %-26s on %-26s computed %6.4f expected %6.4f "
               "deviation %.4f threshold AA %.1f%s\n",
               detail->theme, detail->fg, detail->bg,
               detail->computed, detail->expected, detail->deviation,
               PRISM_AA_NORMAL,
               detail->passes_aa ? " (below table agreement)" : " (below AA)");
    }

    printf("Checked %zu pair x theme combinations (%zu pairs x %zu themes).\n",
           report.total, table->count, table->theme_count);
    printf("AA normal text (>= %.1f): %zu/%zu passed.\n",
           PRISM_AA_NORMAL, report.passed_aa, report.total);
    printf("Agreement with table (within %.2f): %zu/%zu.\n",
           AGREEMENT_TOLERANCE, report.agreed, report.total);
    printf("Worst deviation: %.6f (%s %s on %s, computed %.4f, expected %.4f).\n",
           report.worst_deviation, report.worst.theme,
           report.worst.fg, report.worst.bg,
           report.worst.computed, report.worst.expected);

    if (report.passed_aa == report.total && report.agreed == report.total) {
        printf("PASS: all %zu checks pass AA and agree with the table.\n",
               report.total);
        exit_code = 0;
    } else {
        printf("FAIL: %zu check(s) failed (see above).\n",
               report.failure_count);
        exit_code = 1;
    }

    prism_check_report_free(&report);
    prism_table_free(table);
    prism_colors_free(colors);
    return exit_code;
}

static int cmd_ratio(int argc, char **argv) {
    double ratio = 0.0;
    prism_verdict verdict;
    int rc = 0;

    if (argc != 4) {
        fprintf(stderr, "prism-guard: ratio needs two hex colours\n");
        fprintf(stderr, "usage: prism-guard ratio <fg-hex> <bg-hex>\n");
        return 2;
    }
    rc = prism_contrast_ratio_hex(argv[2], argv[3], &ratio);
    if (rc != PRISM_OK) {
        fprintf(stderr, "prism-guard: invalid colour: %s\n",
                prism_error_string(rc));
        return 1;
    }
    verdict = prism_verdict_for(ratio);
    printf("fg: %s  bg: %s\n", argv[2], argv[3]);
    printf("contrast ratio: %.4f:1\n", ratio);
    printf("verdict: %s\n", prism_verdict_label(verdict));
    printf("AA normal text (>= %.1f): %s\n", PRISM_AA_NORMAL,
           prism_passes_aa_normal(ratio) ? "PASS" : "FAIL");
    printf("AA large text  (>= %.1f): %s\n", PRISM_AA_LARGE,
           prism_passes_aa_large(ratio) ? "PASS" : "FAIL");
    printf("AAA normal text (>= %.1f): %s\n", PRISM_AAA_NORMAL,
           prism_passes_aaa_normal(ratio) ? "PASS" : "FAIL");
    return 0;
}

static int cmd_theme(int argc, char **argv) {
    const char *colors_path = DEFAULT_COLORS_PATH;
    const char *table_path = DEFAULT_TABLE_PATH;
    int colors_default = 1;
    int table_default = 1;
    const char *name = NULL;
    prism_colors *colors = NULL;
    const prism_theme *theme = NULL;
    size_t i = 0;
    int rc = 0;

    if (argc < 3) {
        fprintf(stderr, "prism-guard: theme needs a theme name\n");
        fprintf(stderr, "usage: prism-guard theme <name> [--colors <path>]\n");
        return 2;
    }
    name = argv[2];
    if (parse_paths(argc, argv, 3, &colors_path, &table_path,
                    &colors_default, &table_default) != 0) {
        return 2;
    }
    rc = load_colors_or_die(colors_path, colors_default, &colors);
    if (rc != PRISM_OK) {
        return 1;
    }
    theme = prism_find_theme(colors, name);
    if (theme == NULL) {
        fprintf(stderr, "prism-guard: unknown theme '%s'; available themes:",
                name);
        for (i = 0; i < colors->count; i++) {
            fprintf(stderr, " %s", colors->themes[i].name);
        }
        fprintf(stderr, "\n");
        prism_colors_free(colors);
        return 1;
    }
    printf("theme: %s (%zu tokens)\n", theme->name, theme->count);
    for (i = 0; i < theme->count; i++) {
        printf("%-28s %s\n", theme->entries[i].key, theme->entries[i].hex);
    }
    prism_colors_free(colors);
    return 0;
}

int main(int argc, char **argv) {
    if (argc < 2) {
        print_usage(stderr);
        return 2;
    }
    if (strcmp(argv[1], "check") == 0) {
        return cmd_check(argc, argv);
    }
    if (strcmp(argv[1], "ratio") == 0) {
        return cmd_ratio(argc, argv);
    }
    if (strcmp(argv[1], "theme") == 0) {
        return cmd_theme(argc, argv);
    }
    if (strcmp(argv[1], "help") == 0 || strcmp(argv[1], "--help") == 0 ||
        strcmp(argv[1], "-h") == 0) {
        print_usage(stdout);
        return 0;
    }
    fprintf(stderr, "prism-guard: unknown command: %s\n", argv[1]);
    print_usage(stderr);
    return 2;
}
