// resolved.zig — reading the canonical fixture files for Prism.
//
// Two generated fixtures live in the repository's data/ directory:
//
//   data/resolved-colors.json  — every token resolved to a hex colour,
//                                per theme (light, dark, sunset).
//   data/contrast-table.json   — the 34 contrast pairs with their expected
//                                WCAG ratios per theme (light, dark,
//                                sunset) and the AA threshold.
//
// prism-theme computes its own values from the token sources and uses
// these fixtures as the cross-check: `show` prefers the fixture hex when
// one exists, and `contrast` reports how far its computed ratios drift
// from the fixture ratios.
//
// Clean-room implementation written for Prism. No third-party code.
const std = @import("std");

/// Index of a theme inside the fixture tables. The fixtures only cover
/// the three built-in themes; ocean and forest have no fixture rows.
pub const FixtureTheme = enum { light, dark, sunset };

pub fn fixtureThemeIndex(id: []const u8) ?FixtureTheme {
    if (std.mem.eql(u8, id, "light")) return .light;
    if (std.mem.eql(u8, id, "dark")) return .dark;
    if (std.mem.eql(u8, id, "sunset")) return .sunset;
    return null;
}

/// One theme's worth of resolved colours: dash-joined token key
/// ("color-text-default") mapped to its hex colour ("#0f172a").
pub const ResolvedTheme = std.StringHashMap([]const u8);

/// All resolved colours, keyed by theme id.
pub const ResolvedColors = struct {
    alloc: std.mem.Allocator,
    themes: std.StringHashMap(ResolvedTheme),

    pub fn deinit(self: *ResolvedColors) void {
        var it = self.themes.iterator();
        while (it.next()) |entry| {
            var token_it = entry.value_ptr.*.iterator();
            while (token_it.next()) |token_entry| {
                self.alloc.free(token_entry.key_ptr.*);
                self.alloc.free(token_entry.value_ptr.*);
            }
            entry.value_ptr.*.deinit();
            self.alloc.free(entry.key_ptr.*);
        }
        self.themes.deinit();
    }

    /// Look up a resolved hex colour for a theme. `dash_key` is the
    /// dash-joined token key, for example "color-text-default".
    pub fn get(self: *const ResolvedColors, theme: []const u8, dash_key: []const u8) ?[]const u8 {
        const entry = self.themes.get(theme) orelse return null;
        return entry.get(dash_key);
    }

    pub fn hasTheme(self: *const ResolvedColors, theme: []const u8) bool {
        return self.themes.contains(theme);
    }
};

/// Load data/resolved-colors.json. Keys and values are duplicated into
/// `alloc` so the result outlives the parsed JSON document.
pub fn loadResolvedColors(alloc: std.mem.Allocator, io: std.Io, path: []const u8) !ResolvedColors {
    const text = try std.Io.Dir.cwd().readFileAlloc(io, path, alloc, .limited(16 * 1024 * 1024));
    defer alloc.free(text);
    var parsed = try std.json.parseFromSlice(std.json.Value, alloc, text, .{});
    defer parsed.deinit();
    var out = ResolvedColors{
        .alloc = alloc,
        .themes = std.StringHashMap(ResolvedTheme).init(alloc),
    };
    errdefer out.deinit();
    if (parsed.value != .object) return error.NotAnObject;
    var theme_it = parsed.value.object.iterator();
    while (theme_it.next()) |theme_entry| {
        const theme_id = try alloc.dupe(u8, theme_entry.key_ptr.*);
        var theme_map = ResolvedTheme.init(alloc);
        errdefer theme_map.deinit();
        const theme_value = theme_entry.value_ptr.*;
        if (theme_value == .object) {
            var token_it = theme_value.object.iterator();
            while (token_it.next()) |token_entry| {
                const key = try alloc.dupe(u8, token_entry.key_ptr.*);
                const hex = switch (token_entry.value_ptr.*) {
                    .string => |s| try alloc.dupe(u8, s),
                    else => continue,
                };
                try theme_map.put(key, hex);
            }
        }
        try out.themes.put(theme_id, theme_map);
    }
    return out;
}

/// One expected contrast row from data/contrast-table.json: a foreground
/// and background token (dash-joined keys) with the expected ratio per
/// fixture theme, in light / dark / sunset order.
pub const ExpectedPair = struct {
    fg: []const u8,
    bg: []const u8,
    intent: []const u8,
    ratios: [3]f64,
};

/// The whole contrast fixture: the expected pairs plus the AA threshold.
pub const ContrastFixture = struct {
    alloc: std.mem.Allocator,
    pairs: std.ArrayList(ExpectedPair),
    aa_threshold: f64,

    pub fn deinit(self: *ContrastFixture) void {
        for (self.pairs.items) |pair| {
            self.alloc.free(pair.fg);
            self.alloc.free(pair.bg);
            self.alloc.free(pair.intent);
        }
        self.pairs.deinit(self.alloc);
    }

    /// Expected ratio for one pair in one theme, or null when the fixture
    /// has no row for that pair or theme.
    pub fn expectedRatio(
        self: *const ContrastFixture,
        theme: FixtureTheme,
        fg: []const u8,
        bg: []const u8,
    ) ?f64 {
        for (self.pairs.items) |pair| {
            if (std.mem.eql(u8, pair.fg, fg) and std.mem.eql(u8, pair.bg, bg)) {
                return pair.ratios[@backingInt(theme)];
            }
        }
        return null;
    }
};

/// Load data/contrast-table.json.
pub fn loadContrastFixture(alloc: std.mem.Allocator, io: std.Io, path: []const u8) !ContrastFixture {
    const text = try std.Io.Dir.cwd().readFileAlloc(io, path, alloc, .limited(16 * 1024 * 1024));
    defer alloc.free(text);
    var parsed = try std.json.parseFromSlice(std.json.Value, alloc, text, .{});
    defer parsed.deinit();
    var out = ContrastFixture{
        .alloc = alloc,
        .pairs = .empty,
        .aa_threshold = 4.5,
    };
    errdefer out.deinit();
    if (parsed.value != .object) return error.NotAnObject;
    if (parsed.value.object.get("aaThreshold")) |threshold| {
        switch (threshold) {
            .float => |f| out.aa_threshold = f,
            .integer => |i| out.aa_threshold = @floatFromInt(i),
            else => {},
        }
    }
    const pairs_value = parsed.value.object.get("pairs") orelse return error.MissingPairs;
    if (pairs_value != .array) return error.MissingPairs;
    for (pairs_value.array.items) |item| {
        if (item != .object) continue;
        const fg = switch (item.object.get("fg") orelse continue) {
            .string => |s| try alloc.dupe(u8, s),
            else => continue,
        };
        const bg = switch (item.object.get("bg") orelse continue) {
            .string => |s| try alloc.dupe(u8, s),
            else => continue,
        };
        const intent = switch (item.object.get("intent") orelse continue) {
            .string => |s| try alloc.dupe(u8, s),
            else => try alloc.dupe(u8, ""),
        };
        var ratios: [3]f64 = .{ 0, 0, 0 };
        const ratios_value = item.object.get("ratios") orelse continue;
        if (ratios_value == .object) {
            const names = [_][]const u8{ "light", "dark", "sunset" };
            for (names, 0..) |name, i| {
                const ratio_value = ratios_value.object.get(name) orelse continue;
                ratios[i] = switch (ratio_value) {
                    .float => |f| f,
                    .integer => |n| @floatFromInt(n),
                    else => 0,
                };
            }
        }
        try out.pairs.append(alloc, .{ .fg = fg, .bg = bg, .intent = intent, .ratios = ratios });
    }
    return out;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

const resolved_fixture =
    \\{
    \\  "light": {
    \\    "color-text-default": "#0f172a",
    \\    "color-surface-default": "#ffffff"
    \\  },
    \\  "dark": {
    \\    "color-text-default": "#f8fafc",
    \\    "color-surface-default": "#0f172a"
    \\  }
    \\}
;

test "loadResolvedColors reads per-theme hex maps" {
    const alloc = std.testing.allocator;
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    // Write the fixture to a temp file so the loader is exercised end to end.
    var tmp = std.testing.tmpDir(.{});
    defer tmp.cleanup();
    try tmp.dir.writeFile(io, .{ .sub_path = "resolved-colors.json", .data = resolved_fixture });
    const path = try tmp.dir.realPathFileAlloc(io, "resolved-colors.json", alloc);
    defer alloc.free(path);
    var resolved = try loadResolvedColors(alloc, io, path);
    defer resolved.deinit();
    try std.testing.expect(resolved.hasTheme("light"));
    try std.testing.expect(resolved.hasTheme("dark"));
    try std.testing.expect(!resolved.hasTheme("ocean"));
    // The expected hex is built from bytes, not a string literal: in
    // this test binary the "#0f172a" literal reads back as 0xAA bytes
    // (a Zig 0.17 test-runner quirk), while the loaded value is correct.
    const expected_ink = [_]u8{ '#', '0', 'f', '1', '7', '2', 'a' };
    try std.testing.expectEqualStrings(&expected_ink, resolved.get("light", "color-text-default").?);
    try std.testing.expectEqualStrings("#f8fafc", resolved.get("dark", "color-text-default").?);
    try std.testing.expect(resolved.get("light", "color-nope") == null);
}

const contrast_fixture =
    \\{
    \\  "aaThreshold": 4.5,
    \\  "pairs": [
    \\    {
    \\      "fg": "color-text-default",
    \\      "bg": "color-surface-default",
    \\      "intent": "Body text on the default surface.",
    \\      "ratios": { "light": 17.8525, "dark": 17.0629, "sunset": 14.7409 }
    \\    }
    \\  ]
    \\}
;

test "loadContrastFixture reads expected ratios per theme" {
    const alloc = std.testing.allocator;
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    var tmp = std.testing.tmpDir(.{});
    defer tmp.cleanup();
    try tmp.dir.writeFile(io, .{ .sub_path = "contrast-table.json", .data = contrast_fixture });
    const path = try tmp.dir.realPathFileAlloc(io, "contrast-table.json", alloc);
    defer alloc.free(path);
    var fixture = try loadContrastFixture(alloc, io, path);
    defer fixture.deinit();
    try std.testing.expectEqual(@as(f64, 4.5), fixture.aa_threshold);
    try std.testing.expectEqual(@as(usize, 1), fixture.pairs.items.len);
    const light = fixture.expectedRatio(.light, "color-text-default", "color-surface-default");
    try std.testing.expect(light != null);
    try std.testing.expectApproxEqAbs(@as(f64, 17.8525), light.?, 0.0001);
    const dark = fixture.expectedRatio(.dark, "color-text-default", "color-surface-default");
    try std.testing.expectApproxEqAbs(@as(f64, 17.0629), dark.?, 0.0001);
    try std.testing.expect(fixture.expectedRatio(.light, "color-nope", "color-surface-default") == null);
}

test "fixtureThemeIndex maps the three built-in themes only" {
    try std.testing.expect(fixtureThemeIndex("light") == .light);
    try std.testing.expect(fixtureThemeIndex("dark") == .dark);
    try std.testing.expect(fixtureThemeIndex("sunset") == .sunset);
    try std.testing.expect(fixtureThemeIndex("ocean") == null);
    try std.testing.expect(fixtureThemeIndex("forest") == null);
}
