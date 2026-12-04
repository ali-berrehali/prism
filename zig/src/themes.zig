// themes.zig — theme registry, loading, coverage and diff for Prism.
//
// Prism has five themes. Light is the base: its 27 semantic colour
// tokens live in tokens/semantic/color.json and it has no overrides.
// Dark overrides 19 of them (tokens/semantic/color.dark.json). Sunset,
// Ocean and Forest are marketplace-style themes in tokens/themes/*.json
// that override 11, 14 and 14 tokens respectively. Coverage is the share
// of the 27 semantic tokens a theme overrides:
//
//   dark 19/27 = 70%, ocean 14/27 = 52%, forest 14/27 = 52%,
//   sunset 11/27 = 41%, light 0/27 = 0% (Phase 4 figures).
//
// A theme's effective colours are the base semantic tokens with its
// overrides applied, every value resolved through the primitive tokens.
// Ocean and Forest have no rows in data/resolved-colors.json, so their
// values resolve through the same primitives — the same rule the web
// marketplace uses.
//
// Clean-room implementation written for Prism. No third-party code.
const std = @import("std");
const root = @import("root.zig");
const tokens = @import("tokens.zig");
const resolved_mod = @import("resolved.zig");

/// How many semantic colour tokens the base theme defines.
pub const semantic_token_total: usize = 27;

/// One theme in the registry. `file` is the repository-root-relative
/// path of the override file, or null for the base (light) theme, which
/// has no override file.
pub const ThemeDef = struct {
    id: []const u8,
    name: []const u8,
    file: ?[]const u8,
    blurb: []const u8,
};

/// The five themes, in the order `list` reports them.
pub const known_themes: [5]ThemeDef = .{
    .{ .id = "light", .name = "Light", .file = null, .blurb = "Base theme: the 27 semantic tokens as defined." },
    .{ .id = "dark", .name = "Dark", .file = "tokens/semantic/color.dark.json", .blurb = "Dark theme: 19 semantic overrides." },
    .{ .id = "sunset", .name = "Sunset", .file = "tokens/themes/sunset.json", .blurb = "Sunset brand theme: 11 semantic overrides." },
    .{ .id = "ocean", .name = "Ocean", .file = "tokens/themes/ocean.json", .blurb = "Ocean marketplace theme: 14 semantic overrides." },
    .{ .id = "forest", .name = "Forest", .file = "tokens/themes/forest.json", .blurb = "Forest marketplace theme: 14 semantic overrides." },
};

/// Look a theme up by id. Returns null for an unknown id.
pub fn findTheme(id: []const u8) ?ThemeDef {
    for (known_themes) |def| {
        if (std.mem.eql(u8, def.id, id)) return def;
    }
    return null;
}

/// Coverage percent of the semantic tokens, rounded to the nearest whole
/// percent: 19/27 -> 70, 14/27 -> 52, 11/27 -> 41, 0/27 -> 0.
pub fn coveragePercent(override_count: usize, total: usize) u32 {
    if (total == 0) return 0;
    const ratio = @as(f64, @floatFromInt(override_count)) / @as(f64, @floatFromInt(total)) * 100.0;
    return @intFromFloat(@round(ratio));
}

/// One loaded theme: its definition plus its override tokens, sorted by path.
pub const Theme = struct {
    def: ThemeDef,
    overrides: tokens.TokenList,

    pub fn deinit(self: *Theme, alloc: std.mem.Allocator) void {
        tokens.deinitTokenList(alloc, &self.overrides);
    }

    pub fn coverage(self: *const Theme) u32 {
        return coveragePercent(self.overrides.items.len, semantic_token_total);
    }
};

/// Everything the commands need, loaded once from the repository root:
/// the primitive tokens, the base semantic tokens, and both fixtures.
pub const Store = struct {
    alloc: std.mem.Allocator,
    io: std.Io,
    root_path: []const u8,
    primitives: tokens.TokenList,
    base: tokens.TokenList,
    resolved: resolved_mod.ResolvedColors,
    contrast_fixture: resolved_mod.ContrastFixture,

    pub fn deinit(self: *Store) void {
        tokens.deinitTokenList(self.alloc, &self.primitives);
        tokens.deinitTokenList(self.alloc, &self.base);
        self.resolved.deinit();
        self.contrast_fixture.deinit();
    }

    /// Load the store from a repository root.
    pub fn load(alloc: std.mem.Allocator, io: std.Io, root_path: []const u8) !Store {
        const primitives_path = try root.joinRoot(alloc, root_path, "tokens/primitives/color.json");
        const base_path = try root.joinRoot(alloc, root_path, "tokens/semantic/color.json");
        const resolved_path = try root.joinRoot(alloc, root_path, "data/resolved-colors.json");
        const contrast_path = try root.joinRoot(alloc, root_path, "data/contrast-table.json");
        return Store{
            .alloc = alloc,
            .io = io,
            .root_path = root_path,
            .primitives = try tokens.loadTokens(alloc, io, primitives_path),
            .base = try tokens.loadTokens(alloc, io, base_path),
            .resolved = try resolved_mod.loadResolvedColors(alloc, io, resolved_path),
            .contrast_fixture = try resolved_mod.loadContrastFixture(alloc, io, contrast_path),
        };
    }

    /// Load one theme's overrides. Returns error.UnknownTheme for an id
    /// that is not in the registry.
    pub fn loadTheme(self: *Store, id: []const u8) !Theme {
        const def = findTheme(id) orelse return error.UnknownTheme;
        var overrides: tokens.TokenList = .empty;
        if (def.file) |rel| {
            const path = try root.joinRoot(self.alloc, self.root_path, rel);
            overrides = try tokens.loadTokens(self.alloc, self.io, path);
        }
        return Theme{ .def = def, .overrides = overrides };
    }

    /// The combined lookup table for resolving values: primitives first,
    /// then the base semantic tokens (so a reference may point at either,
    /// and chains may pass through a semantic token).
    fn lookupTable(self: *const Store) !tokens.TokenList {
        var combined: tokens.TokenList = .empty;
        try combined.appendSlice(self.alloc, self.primitives.items);
        try combined.appendSlice(self.alloc, self.base.items);
        return combined;
    }

    /// The effective colours of a theme: every base semantic token
    /// resolved to hex, with the theme's overrides applied on top.
    /// The returned map is keyed by dotted path ("color.text.default")
    /// and owned by the store allocator.
    pub fn effectiveColors(
        self: *Store,
        theme: *const Theme,
    ) !std.StringHashMap([]const u8) {
        var combined = try self.lookupTable();
        defer combined.deinit(self.alloc);
        const lookup = tokens.TokenTable{ .tokens = combined.items };
        var out = std.StringHashMap([]const u8).init(self.alloc);
        for (self.base.items) |token| {
            const hex = tokens.resolveValue(token.raw, lookup) orelse continue;
            try out.put(token.path, hex);
        }
        for (theme.overrides.items) |token| {
            const hex = tokens.resolveValue(token.raw, lookup) orelse continue;
            try out.put(token.path, hex);
        }
        return out;
    }

    /// The resolved hex for one token path in one theme. Prefers the
    /// canonical data/resolved-colors.json fixture when it has a row for
    /// the theme (light, dark, sunset); otherwise resolves the value
    /// from the token sources, which is how ocean and forest values are
    /// produced. Returns null when the token cannot be resolved at all.
    pub fn resolvedHexFor(
        self: *Store,
        theme: *const Theme,
        path: []const u8,
    ) !?[]const u8 {
        const dash_key = try dottedToDash(self.alloc, path);
        if (self.resolved.get(theme.def.id, dash_key)) |hex| return hex;
        var effective = try self.effectiveColors(theme);
        defer effective.deinit();
        return effective.get(path);
    }
};

/// Convert a dotted token path ("color.text.default") to the dash-joined
/// key used by the fixtures ("color-text-default").
pub fn dottedToDash(alloc: std.mem.Allocator, path: []const u8) ![]const u8 {
    const out = try alloc.dupe(u8, path);
    for (out) |*c| {
        if (c.* == '.') c.* = '-';
    }
    return out;
}

/// Convert a dash-joined fixture key ("color-text-default") back to a
/// dotted token path ("color.text.default").
pub fn dashToDotted(alloc: std.mem.Allocator, key: []const u8) ![]const u8 {
    const out = try alloc.dupe(u8, key);
    for (out) |*c| {
        if (c.* == '-') c.* = '.';
    }
    return out;
}

/// One token whose effective colour differs between two themes.
pub const DiffEntry = struct {
    path: []const u8,
    a_hex: []const u8,
    b_hex: []const u8,
};

/// Compare two effective-colour maps over the base token paths and
/// return the tokens whose resolved hex differs, sorted by path.
pub fn diffEffective(
    alloc: std.mem.Allocator,
    base_paths: []const tokens.Token,
    a: *const std.StringHashMap([]const u8),
    b: *const std.StringHashMap([]const u8),
) !std.ArrayList(DiffEntry) {
    var out = std.ArrayList(DiffEntry).empty;
    for (base_paths) |token| {
        const a_hex = a.get(token.path) orelse continue;
        const b_hex = b.get(token.path) orelse continue;
        if (!std.mem.eql(u8, a_hex, b_hex)) {
            try out.append(alloc, .{ .path = token.path, .a_hex = a_hex, .b_hex = b_hex });
        }
    }
    return out;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test "findTheme accepts the five themes and rejects anything else" {
    try std.testing.expect(findTheme("light") != null);
    try std.testing.expect(findTheme("dark") != null);
    try std.testing.expect(findTheme("sunset") != null);
    try std.testing.expect(findTheme("ocean") != null);
    try std.testing.expect(findTheme("forest") != null);
    try std.testing.expect(findTheme("midnight") == null);
    try std.testing.expect(findTheme("") == null);
    try std.testing.expect(findTheme("Dark") == null);
    try std.testing.expectEqualStrings("Dark", findTheme("dark").?.name);
}

test "coveragePercent reproduces the Phase 4 figures" {
    try std.testing.expectEqual(@as(u32, 70), coveragePercent(19, 27));
    try std.testing.expectEqual(@as(u32, 52), coveragePercent(14, 27));
    try std.testing.expectEqual(@as(u32, 41), coveragePercent(11, 27));
    try std.testing.expectEqual(@as(u32, 0), coveragePercent(0, 27));
    try std.testing.expectEqual(@as(u32, 100), coveragePercent(27, 27));
    try std.testing.expectEqual(@as(u32, 0), coveragePercent(0, 0));
}

test "dottedToDash and dashToDotted round-trip" {
    const alloc = std.testing.allocator;
    const dash = try dottedToDash(alloc, "color.text.default");
    defer alloc.free(dash);
    try std.testing.expectEqualStrings("color-text-default", dash);
    const dotted = try dashToDotted(alloc, "color-interactive-hover");
    defer alloc.free(dotted);
    try std.testing.expectEqualStrings("color.interactive.hover", dotted);
}

test "real theme files carry the Phase 4 override counts" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    const root_path = (try root.findRepoRoot(a, io, null, null)).?;
    var store = try Store.load(a, io, root_path);
    defer store.deinit();

    try std.testing.expectEqual(@as(usize, 27), store.base.items.len);

    var dark = try store.loadTheme("dark");
    defer dark.deinit(a);
    try std.testing.expectEqual(@as(usize, 19), dark.overrides.items.len);
    try std.testing.expectEqual(@as(u32, 70), dark.coverage());

    var ocean = try store.loadTheme("ocean");
    defer ocean.deinit(a);
    try std.testing.expectEqual(@as(usize, 14), ocean.overrides.items.len);
    try std.testing.expectEqual(@as(u32, 52), ocean.coverage());

    var forest = try store.loadTheme("forest");
    defer forest.deinit(a);
    try std.testing.expectEqual(@as(usize, 14), forest.overrides.items.len);
    try std.testing.expectEqual(@as(u32, 52), forest.coverage());

    var sunset = try store.loadTheme("sunset");
    defer sunset.deinit(a);
    try std.testing.expectEqual(@as(usize, 11), sunset.overrides.items.len);
    try std.testing.expectEqual(@as(u32, 41), sunset.coverage());

    var light = try store.loadTheme("light");
    defer light.deinit(a);
    try std.testing.expectEqual(@as(usize, 0), light.overrides.items.len);
    try std.testing.expectEqual(@as(u32, 0), light.coverage());

    try std.testing.expectError(error.UnknownTheme, store.loadTheme("midnight"));
}

test "effective colours match the resolved-colours fixture" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    const root_path = (try root.findRepoRoot(a, io, null, null)).?;
    var store = try Store.load(a, io, root_path);
    defer store.deinit();
    // For every fixture theme, every semantic token resolved from the
    // token sources must equal the fixture hex exactly.
    for ([_][]const u8{ "light", "dark", "sunset" }) |theme_id| {
        var theme = try store.loadTheme(theme_id);
        defer theme.deinit(a);
        var effective = try store.effectiveColors(&theme);
        defer effective.deinit();
        for (store.base.items) |token| {
            const dash_key = try dottedToDash(a, token.path);
            const fixture_hex = store.resolved.get(theme_id, dash_key).?;
            const computed = effective.get(token.path).?;
            try std.testing.expectEqualStrings(fixture_hex, computed);
        }
    }
}

test "ocean resolves through the primitives" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    const root_path = (try root.findRepoRoot(a, io, null, null)).?;
    var store = try Store.load(a, io, root_path);
    defer store.deinit();
    var ocean = try store.loadTheme("ocean");
    defer ocean.deinit(a);
    var effective = try store.effectiveColors(&ocean);
    defer effective.deinit();
    // Ocean interactive.default is {color.sky.700} -> #075985.
    try std.testing.expectEqualStrings("#075985", effective.get("color.interactive.default").?);
    // Ocean surface.default is a literal hex, not a reference.
    try std.testing.expectEqualStrings("#f0f9ff", effective.get("color.surface.default").?);
    // Ocean text.default is {color.sky.900} -> #0c4a6e.
    try std.testing.expectEqualStrings("#0c4a6e", effective.get("color.text.default").?);
}

test "diffEffective finds the tokens that change between two themes" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    const root_path = (try root.findRepoRoot(a, io, null, null)).?;
    var store = try Store.load(a, io, root_path);
    defer store.deinit();
    var dark = try store.loadTheme("dark");
    defer dark.deinit(a);
    var light = try store.loadTheme("light");
    defer light.deinit(a);
    var dark_eff = try store.effectiveColors(&dark);
    defer dark_eff.deinit();
    var light_eff = try store.effectiveColors(&light);
    defer light_eff.deinit();
    var diff = try diffEffective(a, store.base.items, &light_eff, &dark_eff);
    defer diff.deinit(a);
    // Dark overrides 19 tokens, so exactly 19 effective colours differ.
    try std.testing.expectEqual(@as(usize, 19), diff.items.len);
    // Base tokens are path-sorted, so the first differing token is the
    // border default, not the surface default.
    try std.testing.expectEqualStrings("color.border.default", diff.items[0].path);
    // Light vs light differs in nothing.
    var same = try diffEffective(a, store.base.items, &light_eff, &light_eff);
    defer same.deinit(a);
    try std.testing.expectEqual(@as(usize, 0), same.items.len);
}
