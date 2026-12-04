"""Tests for prism_tokens.py — the shared token model.

Covers flattening, naming rules, leaf-type validation, the reference
graph (resolution and cycles), unresolved references, duplicate
literal values, unused primitives, and theme validation. Synthetic
token sets are built directly from Token objects so each check can be
exercised in isolation; the real-repo behaviour is covered in
test_token_lint.py.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from prism_tokens import (
    Finding,
    Token,
    TokenFile,
    TokenSet,
    find_duplicate_literal_values,
    find_reference_cycles,
    find_unresolved_references,
    find_unused_primitives,
    flatten_tree,
    reference_graph,
    resolve_token_value,
    validate_leaf_value,
    validate_theme_data,
    validate_token_name,
)


def make_token(path: str, value: object, type_: str = "color",
               source_file: str = "tokens/semantic/color.json") -> Token:
    return Token(
        path=path,
        type=type_,
        value=value,
        source_file=source_file,
        source_kind="semantic colour (light)",
    )


def make_set(tokens: list[Token]) -> TokenSet:
    by_path = {token.path: token for token in tokens}
    files = [TokenFile(rel_path="tokens/semantic/color.json",
                       kind="semantic colour (light)", raw={}, tokens=by_path)]
    return TokenSet(files=files, by_path=by_path,
                    primitive_colors={}, semantic_colors=dict(by_path))


# ---------------------------------------------------------------------------
# Flattening
# ---------------------------------------------------------------------------


def test_flatten_skips_metadata_keys_and_builds_dotted_paths():
    tree = {
        "$description": "ignored",
        "color": {
            "surface": {
                "default": {"$type": "color", "$value": "{color.neutral.0}"},
                "muted": {"$type": "color", "$value": "#f8fafc"},
            }
        },
    }
    flat = flatten_tree(tree, "", "tokens/semantic/color.json", "semantic")
    assert set(flat) == {"color.surface.default", "color.surface.muted"}
    assert flat["color.surface.default"].value == "{color.neutral.0}"
    assert flat["color.surface.muted"].type == "color"


def test_flatten_keeps_leaf_without_type_as_unknown():
    tree = {"color": {"odd": {"$value": "#ffffff"}}}
    flat = flatten_tree(tree, "", "f.json", "test")
    assert flat["color.odd"].type == "unknown"


def test_flatten_ignores_dollar_keys_inside_groups():
    tree = {"color": {"$type": "color", "surface": {"default": {"$type": "color", "$value": "#fff"}}}}
    flat = flatten_tree(tree, "", "f.json", "test")
    assert set(flat) == {"color.surface.default"}


# ---------------------------------------------------------------------------
# Naming conventions
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("path", [
    "color.surface.default",
    "color.neutral.100",
    "font.size.2xl",
    "radius.full",
])
def test_valid_names_pass(path):
    assert validate_token_name(path) == []


def test_uppercase_name_is_flagged():
    problems = validate_token_name("color.Surface.default")
    assert any("lowercase" in p for p in problems)


def test_name_with_space_is_flagged():
    problems = validate_token_name("color.surface default")
    assert any("space" in p for p in problems)


def test_name_with_empty_segment_is_flagged():
    assert validate_token_name("color..default")
    assert validate_token_name(".color.surface")
    assert validate_token_name("color.surface.")


def test_name_with_invalid_segment_is_flagged():
    problems = validate_token_name("color.surface_default")
    assert problems, "underscore is not allowed in a path segment"


# ---------------------------------------------------------------------------
# Leaf-type validation
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("value", ["#ffffff", "#fff", "#ffffffff", "{color.neutral.0}"])
def test_valid_colour_values_pass(value):
    assert validate_leaf_value(make_token("color.a", value)) == []


@pytest.mark.parametrize("value", ["red", "rgb(1,2,3)", "#12", 123, None])
def test_invalid_colour_values_fail(value):
    assert validate_leaf_value(make_token("color.a", value))


@pytest.mark.parametrize("value", ["24px", "0px", "9999px", "1.5rem", 24, 0])
def test_valid_dimension_values_pass(value):
    assert validate_leaf_value(make_token("spacing.4", value, "dimension")) == []


@pytest.mark.parametrize("value", ["wide", "px", "24 pt", ""])
def test_invalid_dimension_values_fail(value):
    assert validate_leaf_value(make_token("spacing.4", value, "dimension"))


@pytest.mark.parametrize("value", ["1.5", "700", 1.5, 700])
def test_valid_number_values_pass(value):
    assert validate_leaf_value(make_token("font.line-height.normal", value, "number")) == []


def test_invalid_number_value_fails():
    assert validate_leaf_value(make_token("font.x", "tall", "number"))


@pytest.mark.parametrize("value", [400, 700, "bold", "normal", "500"])
def test_valid_font_weight_values_pass(value):
    assert validate_leaf_value(make_token("font.weight.bold", value, "fontWeight")) == []


@pytest.mark.parametrize("value", [50, 1000, "heavy", ""])
def test_invalid_font_weight_values_fail(value):
    assert validate_leaf_value(make_token("font.weight.x", value, "fontWeight"))


def test_valid_font_family_passes():
    token = make_token("font.family.sans", "ui-sans-serif, system-ui", "fontFamily")
    assert validate_leaf_value(token) == []


def test_empty_font_family_fails():
    token = make_token("font.family.sans", "   ", "fontFamily")
    assert validate_leaf_value(token)


def test_unknown_type_fails():
    token = make_token("color.a", "#ffffff", "gradient")
    problems = validate_leaf_value(token)
    assert any("Unknown $type" in p for p in problems)


# ---------------------------------------------------------------------------
# Reference graph: resolution and cycles
# ---------------------------------------------------------------------------


def test_reference_graph_maps_referencing_tokens_only():
    token_set = make_set([
        make_token("color.a", "{color.b}"),
        make_token("color.b", "#ffffff"),
    ])
    assert reference_graph(token_set) == {"color.a": "color.b"}


def test_resolve_follows_a_chain_to_a_literal():
    token_set = make_set([
        make_token("color.a", "{color.b}"),
        make_token("color.b", "{color.c}"),
        make_token("color.c", "#112233"),
    ])
    assert resolve_token_value("color.a", token_set) == "#112233"


def test_resolve_unknown_path_raises_key_error():
    token_set = make_set([make_token("color.a", "{color.missing}")])
    with pytest.raises(KeyError, match="color.missing"):
        resolve_token_value("color.a", token_set)


def test_resolve_cycle_raises_value_error():
    token_set = make_set([
        make_token("color.a", "{color.b}"),
        make_token("color.b", "{color.a}"),
    ])
    with pytest.raises(ValueError, match="Circular"):
        resolve_token_value("color.a", token_set)


def test_find_cycles_reports_the_full_cycle_path():
    graph = {"color.a": "color.b", "color.b": "color.c", "color.c": "color.a"}
    cycles = find_reference_cycles(graph)
    assert len(cycles) == 1
    assert cycles[0] == ["color.a", "color.b", "color.c", "color.a"]


def test_find_cycles_reports_a_self_reference():
    cycles = find_reference_cycles({"color.a": "color.a"})
    assert cycles == [["color.a", "color.a"]]


def test_find_cycles_ignores_acyclic_chains():
    graph = {"color.a": "color.b", "color.b": "color.c"}
    assert find_reference_cycles(graph) == []


def test_find_cycles_reports_two_independent_cycles():
    graph = {
        "color.a": "color.b", "color.b": "color.a",
        "color.x": "color.y", "color.y": "color.x",
    }
    cycles = find_reference_cycles(graph)
    assert sorted(tuple(c) for c in cycles) == [
        ("color.a", "color.b", "color.a"),
        ("color.x", "color.y", "color.x"),
    ]


def test_unresolved_reference_is_reported_with_the_bad_path():
    token_set = make_set([
        make_token("color.a", "{color.missing}"),
        make_token("color.b", "#ffffff"),
    ])
    findings = find_unresolved_references(token_set)
    assert len(findings) == 1
    assert findings[0].severity == "error"
    assert findings[0].code == "unresolved-reference"
    assert "color.missing" in findings[0].message


# ---------------------------------------------------------------------------
# Duplicate literals and unused primitives
# ---------------------------------------------------------------------------


def test_duplicate_literal_value_warns_with_the_primitive_to_use():
    primitive = Token(path="color.neutral.0", type="color", value="#ffffff",
                      source_file="tokens/primitives/color.json",
                      source_kind="primitive colour")
    semantic = make_token("color.surface.default", "#ffffff")
    token_set = TokenSet(
        files=[
            TokenFile(rel_path="tokens/primitives/color.json", kind="primitive",
                      raw={}, tokens={"color.neutral.0": primitive}),
            TokenFile(rel_path="tokens/semantic/color.json", kind="semantic",
                      raw={}, tokens={"color.surface.default": semantic}),
        ],
        by_path={"color.neutral.0": primitive, "color.surface.default": semantic},
        primitive_colors={"color.neutral.0": primitive},
        semantic_colors={"color.surface.default": semantic},
    )
    findings = find_duplicate_literal_values(token_set)
    assert len(findings) == 1
    assert findings[0].severity == "warning"
    assert findings[0].code == "duplicate-literal-value"
    assert "{color.neutral.0}" in findings[0].message


def test_theme_specific_literal_is_not_a_duplicate():
    primitive = Token(path="color.neutral.0", type="color", value="#ffffff",
                      source_file="tokens/primitives/color.json",
                      source_kind="primitive colour")
    semantic = make_token("color.surface.default", "#fff7ed")
    token_set = TokenSet(
        files=[
            TokenFile(rel_path="tokens/primitives/color.json", kind="primitive",
                      raw={}, tokens={"color.neutral.0": primitive}),
            TokenFile(rel_path="tokens/semantic/color.json", kind="semantic",
                      raw={}, tokens={"color.surface.default": semantic}),
        ],
        by_path={"color.neutral.0": primitive, "color.surface.default": semantic},
        primitive_colors={"color.neutral.0": primitive},
        semantic_colors={"color.surface.default": semantic},
    )
    assert find_duplicate_literal_values(token_set) == []


def test_unused_primitives_are_the_ones_nothing_references():
    primitive_used = Token(path="color.neutral.0", type="color", value="#ffffff",
                           source_file="tokens/primitives/color.json",
                           source_kind="primitive colour")
    primitive_unused = Token(path="color.cyan.500", type="color", value="#0891b2",
                             source_file="tokens/primitives/color.json",
                             source_kind="primitive colour")
    semantic = make_token("color.surface.default", "{color.neutral.0}")
    token_set = TokenSet(
        files=[
            TokenFile(rel_path="tokens/primitives/color.json", kind="primitive",
                      raw={}, tokens={"color.neutral.0": primitive_used,
                                     "color.cyan.500": primitive_unused}),
            TokenFile(rel_path="tokens/semantic/color.json", kind="semantic",
                      raw={}, tokens={"color.surface.default": semantic}),
        ],
        by_path={"color.neutral.0": primitive_used,
                 "color.cyan.500": primitive_unused,
                 "color.surface.default": semantic},
        primitive_colors={"color.neutral.0": primitive_used,
                          "color.cyan.500": primitive_unused},
        semantic_colors={"color.surface.default": semantic},
    )
    unused = find_unused_primitives(token_set)
    assert [token.path for token in unused] == ["color.cyan.500"]


# ---------------------------------------------------------------------------
# Theme validation (mirrors src/lib/theme-validator.ts)
# ---------------------------------------------------------------------------

SEMANTIC = {"color.surface.default", "color.text.default"}
REFERENCES = SEMANTIC | {"color.neutral.0", "color.neutral.900"}


def test_valid_theme_passes():
    data = {"color": {"surface": {"default": {"$type": "color", "$value": "#fff7ed"}}}}
    assert validate_theme_data(data, SEMANTIC, REFERENCES, "theme.json") == []


def test_theme_reference_passes():
    data = {"color": {"surface": {"default": {"$type": "color", "$value": "{color.neutral.0}"}}}}
    assert validate_theme_data(data, SEMANTIC, REFERENCES, "theme.json") == []


def test_theme_unknown_key_is_an_error_naming_the_key():
    data = {"color": {"surface": {"nope": {"$type": "color", "$value": "#ffffff"}}}}
    findings = validate_theme_data(data, SEMANTIC, REFERENCES, "theme.json")
    assert len(findings) == 1
    assert findings[0].code == "theme-unknown-token"
    assert "color.surface.nope" in findings[0].message


def test_theme_bad_colour_is_an_error():
    data = {"color": {"surface": {"default": {"$type": "color", "$value": "orange"}}}}
    findings = validate_theme_data(data, SEMANTIC, REFERENCES, "theme.json")
    assert any(f.code == "theme-bad-colour" for f in findings)


def test_theme_bad_reference_is_an_error():
    data = {"color": {"surface": {"default": {"$type": "color", "$value": "{color.gone}"}}}}
    findings = validate_theme_data(data, SEMANTIC, REFERENCES, "theme.json")
    assert any(f.code == "theme-bad-reference" for f in findings)


def test_theme_non_colour_type_is_an_error():
    data = {"color": {"surface": {"default": {"$type": "dimension", "$value": "#ffffff"}}}}
    findings = validate_theme_data(data, SEMANTIC, REFERENCES, "theme.json")
    assert any(f.code == "theme-bad-type" for f in findings)


def test_theme_non_object_is_an_error():
    findings = validate_theme_data(["not", "an", "object"], SEMANTIC, REFERENCES, "theme.json")
    assert findings and findings[0].code == "theme-not-object"


def test_theme_with_no_tokens_is_an_error():
    findings = validate_theme_data({"$description": "empty"}, SEMANTIC, REFERENCES, "theme.json")
    assert findings and findings[0].code == "theme-empty"


def test_theme_non_string_value_is_an_error():
    data = {"color": {"surface": {"default": {"$type": "color", "$value": 42}}}}
    findings = validate_theme_data(data, SEMANTIC, REFERENCES, "theme.json")
    assert any(f.code == "theme-bad-value" for f in findings)


def test_finding_string_includes_severity_code_and_location():
    finding = Finding(severity="error", code="demo", message="Something broke.",
                      file="tokens/x.json", path="color.a")
    text = str(finding)
    assert "[ERROR]" in text and "demo" in text
    assert "tokens/x.json :: color.a" in text
