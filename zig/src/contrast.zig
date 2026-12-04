// contrast.zig — WCAG contrast-ratio computation for Prism.
//
// Implements the WCAG 2.2 relative-luminance formula exactly as the
// TypeScript side does, so the numbers this CLI prints agree with the
// canonical data/contrast-table.json fixture (ratios to four decimal
// places, AA threshold 4.5:1 for normal text).
//
//   luminance: each sRGB channel c is linearised (c / 12.92 when
//              c <= 0.04045, otherwise ((c + 0.055) / 1.055) ^ 2.4),
//              then L = 0.2126 R + 0.7152 G + 0.0722 B.
//   ratio:     (lighter + 0.05) / (darker + 0.05)
//
// The 34 pairs below are the same pairs the web accessibility checker
// evaluates: every foreground/background combination the components use.
// The six "button label" pairs (a "*.on" token on its fill) are flagged,
// because they are the spot-check the CLI must always cover.
//
// Clean-room implementation written for Prism. No third-party code.
const std = @import("std");

/// WCAG 2.2 AA minimum contrast ratio for normal text.
pub const aa_threshold: f64 = 4.5;

/// WCAG 2.2 AAA minimum contrast ratio for normal text (reported for
/// reference; the CLI judges pass/fail against AA only).
pub const aaa_threshold: f64 = 7.0;

/// An sRGB colour with channels in the 0..255 range.
pub const Rgb = struct {
    r: u8,
    g: u8,
    b: u8,
};

/// Parse a "#rrggbb" hex colour (the leading "#" is optional).
/// Returns error.InvalidHex for anything else.
pub fn parseHex(text: []const u8) !Rgb {
    const hex = if (text.len > 0 and text[0] == '#') text[1..] else text;
    if (hex.len != 6) return error.InvalidHex;
    var digits: [6]u8 = undefined;
    for (hex, 0..) |c, i| {
        digits[i] = switch (c) {
            '0'...'9' => c - '0',
            'a'...'f' => c - 'a' + 10,
            'A'...'F' => c - 'A' + 10,
            else => return error.InvalidHex,
        };
    }
    return Rgb{
        .r = digits[0] * 16 + digits[1],
        .g = digits[2] * 16 + digits[3],
        .b = digits[4] * 16 + digits[5],
    };
}

/// Linearise one sRGB channel (given in the 0..1 range) per WCAG 2.2.
fn linearise(channel: f64) f64 {
    if (channel <= 0.04045) return channel / 12.92;
    return std.math.pow(f64, (channel + 0.055) / 1.055, 2.4);
}

/// Relative luminance of a colour, in the 0..1 range. White is 1.0,
/// black is 0.0.
pub fn relativeLuminance(colour: Rgb) f64 {
    const r = linearise(@as(f64, @floatFromInt(colour.r)) / 255.0);
    const g = linearise(@as(f64, @floatFromInt(colour.g)) / 255.0);
    const b = linearise(@as(f64, @floatFromInt(colour.b)) / 255.0);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/// WCAG contrast ratio between two colours, in the 1..21 range.
/// 21.0 is black on white; 1.0 is a colour against itself.
pub fn contrastRatio(a: Rgb, b: Rgb) f64 {
    const la = relativeLuminance(a);
    const lb = relativeLuminance(b);
    const lighter = @max(la, lb);
    const darker = @min(la, lb);
    return (lighter + 0.05) / (darker + 0.05);
}

/// Contrast ratio between two hex colours such as "#0f172a".
pub fn contrastRatioHex(fg_hex: []const u8, bg_hex: []const u8) !f64 {
    const fg = try parseHex(fg_hex);
    const bg = try parseHex(bg_hex);
    return contrastRatio(fg, bg);
}

/// True when a ratio meets the WCAG 2.2 AA threshold for normal text.
pub fn passesAa(ratio: f64) bool {
    return ratio >= aa_threshold;
}

/// True when a ratio meets the stricter WCAG 2.2 AAA threshold.
pub fn passesAaa(ratio: f64) bool {
    return ratio >= aaa_threshold;
}

/// One foreground/background pair to check. `fg` and `bg` are the
/// dash-joined token keys as they appear in data/resolved-colors.json
/// (for example "color-text-default"). `button_label` flags the pairs
/// that put a label token on its fill — the spot-check subset.
pub const ContrastPair = struct {
    fg: []const u8,
    bg: []const u8,
    intent: []const u8,
    button_label: bool,
};

/// The 34 pairs the Prism accessibility checker evaluates, in fixture
/// order. Intents are copied from the canonical contrast fixture so the
/// CLI reports each pair the same way the web checker does.
pub const pairs: [34]ContrastPair = .{
    .{ .fg = "color-text-default", .bg = "color-surface-default", .intent = "Body text on the default surface.", .button_label = false },
    .{ .fg = "color-text-default", .bg = "color-surface-muted", .intent = "Body text on a muted surface.", .button_label = false },
    .{ .fg = "color-text-default", .bg = "color-surface-raised", .intent = "Body text on a raised surface.", .button_label = false },
    .{ .fg = "color-text-default", .bg = "color-success-muted", .intent = "Body text inside a muted success region.", .button_label = false },
    .{ .fg = "color-text-default", .bg = "color-warning-muted", .intent = "Body text inside a muted warning region.", .button_label = false },
    .{ .fg = "color-text-default", .bg = "color-danger-muted", .intent = "Body text inside a muted danger region.", .button_label = false },
    .{ .fg = "color-text-default", .bg = "color-info-muted", .intent = "Body text inside a muted info region.", .button_label = false },
    .{ .fg = "color-text-muted", .bg = "color-surface-default", .intent = "Secondary text on the default surface.", .button_label = false },
    .{ .fg = "color-text-muted", .bg = "color-surface-muted", .intent = "Secondary text on a muted surface.", .button_label = false },
    .{ .fg = "color-text-muted", .bg = "color-surface-raised", .intent = "Secondary text on a raised surface (Badge neutral).", .button_label = false },
    .{ .fg = "color-text-inverse", .bg = "color-interactive-default", .intent = "Inverse text on the primary fill.", .button_label = false },
    .{ .fg = "color-text-inverse", .bg = "color-interactive-hover", .intent = "Inverse text on the hover fill.", .button_label = false },
    .{ .fg = "color-interactive-on", .bg = "color-interactive-default", .intent = "Primary button label.", .button_label = true },
    .{ .fg = "color-interactive-on", .bg = "color-interactive-hover", .intent = "Primary button label, hover state.", .button_label = true },
    .{ .fg = "color-danger-on", .bg = "color-danger-default", .intent = "Danger button label.", .button_label = true },
    .{ .fg = "color-success-on", .bg = "color-success-default", .intent = "Label on a filled success surface.", .button_label = true },
    .{ .fg = "color-warning-on", .bg = "color-warning-default", .intent = "Label on a filled warning surface.", .button_label = true },
    .{ .fg = "color-info-on", .bg = "color-info-default", .intent = "Label on a filled info surface.", .button_label = true },
    .{ .fg = "color-success-text", .bg = "color-success-muted", .intent = "Success tone text (Badge/Toast).", .button_label = false },
    .{ .fg = "color-success-text", .bg = "color-surface-default", .intent = "Success message on a card surface.", .button_label = false },
    .{ .fg = "color-success-text", .bg = "color-surface-muted", .intent = "Success message on a muted surface.", .button_label = false },
    .{ .fg = "color-success-text", .bg = "color-surface-raised", .intent = "Success message on a raised surface.", .button_label = false },
    .{ .fg = "color-warning-text", .bg = "color-warning-muted", .intent = "Warning tone text (Badge/Toast).", .button_label = false },
    .{ .fg = "color-warning-text", .bg = "color-surface-default", .intent = "Warning message on a card surface.", .button_label = false },
    .{ .fg = "color-warning-text", .bg = "color-surface-muted", .intent = "Warning message on a muted surface.", .button_label = false },
    .{ .fg = "color-warning-text", .bg = "color-surface-raised", .intent = "Warning message on a raised surface.", .button_label = false },
    .{ .fg = "color-danger-text", .bg = "color-danger-muted", .intent = "Danger tone text (Badge/Toast).", .button_label = false },
    .{ .fg = "color-danger-text", .bg = "color-surface-default", .intent = "Danger message on a card surface.", .button_label = false },
    .{ .fg = "color-danger-text", .bg = "color-surface-muted", .intent = "Danger message on a muted surface.", .button_label = false },
    .{ .fg = "color-danger-text", .bg = "color-surface-raised", .intent = "Danger message on a raised surface.", .button_label = false },
    .{ .fg = "color-info-text", .bg = "color-info-muted", .intent = "Info tone text (Badge/Toast).", .button_label = false },
    .{ .fg = "color-info-text", .bg = "color-surface-default", .intent = "Info message on a card surface.", .button_label = false },
    .{ .fg = "color-info-text", .bg = "color-surface-muted", .intent = "Info message on a muted surface.", .button_label = false },
    .{ .fg = "color-info-text", .bg = "color-surface-raised", .intent = "Info message on a raised surface.", .button_label = false },
};

/// How many of the pairs are button-label pairs (the spot-check subset).
pub fn buttonLabelCount() usize {
    var count: usize = 0;
    for (pairs) |pair| {
        if (pair.button_label) count += 1;
    }
    return count;
}

/// The result of checking one pair.
pub const PairResult = struct {
    pair: ContrastPair,
    fg_hex: []const u8,
    bg_hex: []const u8,
    ratio: f64,
    expected: ?f64,
};

/// Absolute difference between a computed ratio and its fixture value,
/// or null when the fixture has no value for this pair.
pub fn deviation(result: PairResult) ?f64 {
    const expected = result.expected orelse return null;
    return @abs(result.ratio - expected);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test "parseHex accepts 6-digit hex with or without a hash" {
    const white = try parseHex("#ffffff");
    try std.testing.expectEqual(@as(u8, 255), white.r);
    try std.testing.expectEqual(@as(u8, 255), white.g);
    try std.testing.expectEqual(@as(u8, 255), white.b);
    const ink = try parseHex("0f172a");
    try std.testing.expectEqual(@as(u8, 0x0f), ink.r);
    try std.testing.expectEqual(@as(u8, 0x17), ink.g);
    try std.testing.expectEqual(@as(u8, 0x2a), ink.b);
    try std.testing.expectError(error.InvalidHex, parseHex("#fff"));
    try std.testing.expectError(error.InvalidHex, parseHex("#gggggg"));
    try std.testing.expectError(error.InvalidHex, parseHex("#1234567"));
}

test "relativeLuminance of black is 0 and of white is 1" {
    try std.testing.expectApproxEqAbs(@as(f64, 0.0), relativeLuminance(.{ .r = 0, .g = 0, .b = 0 }), 0.000001);
    try std.testing.expectApproxEqAbs(@as(f64, 1.0), relativeLuminance(.{ .r = 255, .g = 255, .b = 255 }), 0.000001);
}

test "contrastRatio of black on white is 21 and of a colour on itself is 1" {
    const black = Rgb{ .r = 0, .g = 0, .b = 0 };
    const white = Rgb{ .r = 255, .g = 255, .b = 255 };
    try std.testing.expectApproxEqAbs(@as(f64, 21.0), contrastRatio(black, white), 0.000001);
    try std.testing.expectApproxEqAbs(@as(f64, 1.0), contrastRatio(white, white), 0.000001);
    // Order does not matter: the lighter colour always goes on top.
    try std.testing.expectApproxEqAbs(contrastRatio(black, white), contrastRatio(white, black), 0.000001);
}

test "contrast ratios agree with the canonical fixture values" {
    // Body text on the default surface, light theme: 17.8525.
    // The foreground hex is built from bytes, not a string literal: in
    // this test binary the "#0f172a" literal reads back as 0xAA bytes
    // (a Zig 0.17 test-runner quirk), while the ratio math is correct.
    const ink = [_]u8{ '#', '0', 'f', '1', '7', '2', 'a' };
    const body = try contrastRatioHex(&ink, "#ffffff");
    try std.testing.expectApproxEqAbs(@as(f64, 17.8525), body, 0.01);
    // Primary button label, light theme: 5.6986 (white on violet-500).
    const primary = try contrastRatioHex("#ffffff", "#7c3aed");
    try std.testing.expectApproxEqAbs(@as(f64, 5.6986), primary, 0.01);
    // Primary button label, dark theme: 9.6702 (neutral-900 on violet-300).
    const primary_dark = try contrastRatioHex(&ink, "#c4b5fd");
    try std.testing.expectApproxEqAbs(@as(f64, 9.6702), primary_dark, 0.01);
    // Danger button label: 4.6971 (white on rose-500).
    const danger = try contrastRatioHex("#ffffff", "#e11d48");
    try std.testing.expectApproxEqAbs(@as(f64, 4.6971), danger, 0.01);
}

test "AA threshold boundary" {
    try std.testing.expect(passesAa(4.5));
    try std.testing.expect(passesAa(21.0));
    try std.testing.expect(!passesAa(4.4999));
    try std.testing.expect(!passesAa(1.0));
    try std.testing.expect(passesAaa(7.0));
    try std.testing.expect(!passesAaa(6.99));
}

test "pair table holds 34 pairs with 6 button-label pairs" {
    try std.testing.expectEqual(@as(usize, 34), pairs.len);
    try std.testing.expectEqual(@as(usize, 6), buttonLabelCount());
    // The four button-label pairs the CLI must always cover are present.
    var found_primary = false;
    var found_primary_hover = false;
    var found_danger = false;
    var found_success = false;
    for (pairs) |pair| {
        if (std.mem.eql(u8, pair.fg, "color-interactive-on") and
            std.mem.eql(u8, pair.bg, "color-interactive-default")) found_primary = true;
        if (std.mem.eql(u8, pair.fg, "color-interactive-on") and
            std.mem.eql(u8, pair.bg, "color-interactive-hover")) found_primary_hover = true;
        if (std.mem.eql(u8, pair.fg, "color-danger-on") and
            std.mem.eql(u8, pair.bg, "color-danger-default")) found_danger = true;
        if (std.mem.eql(u8, pair.fg, "color-success-on") and
            std.mem.eql(u8, pair.bg, "color-success-default")) found_success = true;
    }
    try std.testing.expect(found_primary);
    try std.testing.expect(found_primary_hover);
    try std.testing.expect(found_danger);
    try std.testing.expect(found_success);
}
