-- Prism — verification queries for db/schema.sql + db/seed.sql.
--
-- Every check prints one labelled row: check | expected | actual | status.
-- All rows must read PASS for the Phase 4 snapshot (2026-12-04). Run with:
--   psql -d <database> -f db/verify.sql
-- or run db/test.sh, which loads the schema and seed twice on a scratch
-- database and fails if any check reads FAIL.

WITH checks AS (
    -- Token adoption: 23 of 27 semantic tokens used = 85%.
    SELECT 'adoption percent' AS check_name, '85' AS expected,
           (SELECT ROUND(percent)::TEXT
              FROM adoption_summary
             WHERE snapshot_date = DATE '2026-12-04') AS actual
    UNION ALL
    SELECT 'adoption used count', '23',
           (SELECT used_count::TEXT
              FROM adoption_summary
             WHERE snapshot_date = DATE '2026-12-04')
    UNION ALL
    SELECT 'adoption total tokens', '27',
           (SELECT total::TEXT
              FROM adoption_summary
             WHERE snapshot_date = DATE '2026-12-04')
    -- Component usage: 182 total uses, 10 components in use.
    UNION ALL
    SELECT 'component total uses', '182',
           (SELECT total_uses::TEXT
              FROM component_usage_total
             WHERE snapshot_date = DATE '2026-12-04')
    UNION ALL
    SELECT 'components in use', '10',
           (SELECT components_in_use::TEXT
              FROM component_usage_total
             WHERE snapshot_date = DATE '2026-12-04')
    -- Theme coverage percents (rounded): dark 70, ocean 52, forest 52,
    -- sunset 41, light 0.
    UNION ALL
    SELECT 'coverage percent dark', '70',
           (SELECT ROUND(percent)::TEXT
              FROM theme_coverage_summary
             WHERE snapshot_date = DATE '2026-12-04' AND theme_id = 'dark')
    UNION ALL
    SELECT 'coverage percent ocean', '52',
           (SELECT ROUND(percent)::TEXT
              FROM theme_coverage_summary
             WHERE snapshot_date = DATE '2026-12-04' AND theme_id = 'ocean')
    UNION ALL
    SELECT 'coverage percent forest', '52',
           (SELECT ROUND(percent)::TEXT
              FROM theme_coverage_summary
             WHERE snapshot_date = DATE '2026-12-04' AND theme_id = 'forest')
    UNION ALL
    SELECT 'coverage percent sunset', '41',
           (SELECT ROUND(percent)::TEXT
              FROM theme_coverage_summary
             WHERE snapshot_date = DATE '2026-12-04' AND theme_id = 'sunset')
    UNION ALL
    SELECT 'coverage percent light', '0',
           (SELECT ROUND(percent)::TEXT
              FROM theme_coverage_summary
             WHERE snapshot_date = DATE '2026-12-04' AND theme_id = 'light')
    -- Contrast: 102 checks (34 pairs x 3 themes), 0 AA failures.
    UNION ALL
    SELECT 'contrast checks', '102',
           (SELECT SUM(checks)::TEXT FROM contrast_summary)
    UNION ALL
    SELECT 'contrast failures', '0',
           (SELECT SUM(failures)::TEXT FROM contrast_summary)
    -- Token row counts, matching the real token files.
    UNION ALL
    SELECT 'token rows total', '109',
           (SELECT COUNT(*)::TEXT FROM tokens)
    UNION ALL
    SELECT 'primitive token rows', '47',
           (SELECT COUNT(*)::TEXT FROM tokens WHERE kind = 'primitive')
    UNION ALL
    SELECT 'dimension token rows', '35',
           (SELECT COUNT(*)::TEXT FROM tokens WHERE kind = 'dimension')
    UNION ALL
    SELECT 'semantic token rows', '27',
           (SELECT COUNT(*)::TEXT FROM tokens WHERE kind = 'semantic')
    -- Supporting row counts.
    UNION ALL
    SELECT 'theme rows', '5',
           (SELECT COUNT(*)::TEXT FROM themes)
    UNION ALL
    SELECT 'theme override rows', '58',
           (SELECT COUNT(*)::TEXT FROM theme_overrides)
    UNION ALL
    SELECT 'token adoption rows', '27',
           (SELECT COUNT(*)::TEXT
              FROM token_adoption
             WHERE snapshot_date = DATE '2026-12-04')
    UNION ALL
    SELECT 'component usage rows', '10',
           (SELECT COUNT(*)::TEXT
              FROM component_usage
             WHERE snapshot_date = DATE '2026-12-04')
    UNION ALL
    SELECT 'theme coverage rows', '5',
           (SELECT COUNT(*)::TEXT
              FROM theme_coverage
             WHERE snapshot_date = DATE '2026-12-04')
    UNION ALL
    SELECT 'contrast check rows', '102',
           (SELECT COUNT(*)::TEXT FROM contrast_checks)
)
SELECT
    check_name AS check,
    expected,
    COALESCE(actual, '<missing>') AS actual,
    CASE WHEN actual = expected THEN 'PASS' ELSE 'FAIL' END AS status
FROM checks
ORDER BY check_name;

-- Detail: the figures behind the checks, for a human reader.
SELECT '--- adoption_summary ---' AS detail;
SELECT * FROM adoption_summary ORDER BY snapshot_date;

SELECT '--- component_usage_total ---' AS detail;
SELECT * FROM component_usage_total ORDER BY snapshot_date;

SELECT '--- theme_coverage_summary ---' AS detail;
SELECT * FROM theme_coverage_summary
 ORDER BY snapshot_date, percent DESC;

SELECT '--- contrast_summary ---' AS detail;
SELECT * FROM contrast_summary ORDER BY theme;

SELECT '--- token counts by kind ---' AS detail;
SELECT kind, COUNT(*) AS rows FROM tokens GROUP BY kind ORDER BY kind;

SELECT '--- unused semantic tokens ---' AS detail;
SELECT token_path
  FROM token_adoption
 WHERE snapshot_date = DATE '2026-12-04' AND NOT used
 ORDER BY token_path;
