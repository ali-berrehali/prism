// main.zig — prism-theme, the Prism theme inspector CLI.
//
// Reads the real Prism token sources (tokens/semantic/color.json, the
// dark overrides, and the sunset/ocean/forest theme files) plus the
// canonical fixtures (data/resolved-colors.json,
// data/contrast-table.json) and reports on them:
//
//   prism-theme list                  every theme: overrides + coverage
//   prism-theme show <theme>          every override: raw value + resolved hex
//   prism-theme diff <a> <b>           tokens whose effective colour differs
//   prism-theme contrast <theme>      WCAG ratios for the 34 pairs, AA pass/fail
//
// Human text by default; --json for list, show and diff. Exit code 0 on
// success, 1 on unreadable files, 2 on usage errors (unknown theme,
// unknown command, missing argument).
//
// Clean-room implementation written for Prism. No third-party code.
const std = @import("std");
const root_mod = @import("root.zig");
const tokens = @import("tokens.zig");
const themes = @import("themes.zig");
const contrast = @import("contrast.zig");
const resolved_mod = @import("resolved.zig");

pub const version = "0.1.0";

const usage_text =
    \\prism-theme — inspect the Prism design-system themes
    \\
    \\Usage:
    \\  prism-theme [--root <dir>] <command> [args] [--json]
    \\
    \\Commands:
    \\  list                    List all themes with override counts and coverage
    \\  show <theme>            Show every override in a theme with its resolved hex
    \\  diff <theme-a> <theme-b>  Show tokens whose effective colour differs
    \\  contrast <theme>        Check WCAG contrast ratios for the 34 pairs
    \\
    \\Options:
    \\  --root <dir>   Repository root (default: walk up from the working directory)
    \\  --json         Machine-readable JSON output (list, show, diff)
    \\  --help, -h     Show this help
    \\  --version      Show the version
    \\
    \\Themes: light, dark, sunset, ocean, forest
    \\
;

/// A growable text buffer. Commands write here; main flushes the buffer
/// to stdout (or stderr for errors) once, which keeps output ordering
/// simple and makes the commands testable without a terminal.
const Out = struct {
    alloc: std.mem.Allocator,
    buf: std.ArrayList(u8),

    fn init(alloc: std.mem.Allocator) Out {
        return .{ .alloc = alloc, .buf = std.ArrayList(u8).empty };
    }

    fn deinit(self: *Out) void {
        self.buf.deinit(self.alloc);
    }

    fn print(self: *Out, comptime fmt: []const u8, args: anytype) !void {
        const text = try std.fmt.allocPrint(self.alloc, fmt, args);
        defer self.alloc.free(text);
        try self.buf.appendSlice(self.alloc, text);
    }

    fn write(self: *Out, text: []const u8) !void {
        try self.buf.appendSlice(self.alloc, text);
    }

    /// Write `text` followed by spaces up to `width` columns.
    fn pad(self: *Out, text: []const u8, width: usize) !void {
        try self.buf.appendSlice(self.alloc, text);
        var i: usize = text.len;
        while (i < width) : (i += 1) {
            try self.buf.append(self.alloc, ' ');
        }
    }

    fn flushTo(self: *Out, file: std.Io.File, io: std.Io) void {
        file.writeStreamingAll(io, self.buf.items) catch {};
    }
};

/// Write a string as a JSON string literal (quoted, with escaping).
fn jsonString(out: *Out, value: []const u8) !void {
    try out.write("\"");
    for (value) |c| {
        switch (c) {
            '"' => try out.write("\\\""),
            '\\' => try out.write("\\\\"),
            '\n' => try out.write("\\n"),
            '\r' => try out.write("\\r"),
            '\t' => try out.write("\\t"),
            else => try out.buf.append(out.alloc, c),
        }
    }
    try out.write("\"");
}

const Options = struct {
    alloc: std.mem.Allocator,
    root: ?[]const u8 = null,
    json: bool = false,
    help: bool = false,
    show_version: bool = false,
    positionals: std.ArrayList([]const u8),

    fn deinit(self: *Options) void {
        self.positionals.deinit(self.alloc);
    }

    fn command(self: *const Options) ?[]const u8 {
        if (self.positionals.items.len == 0) return null;
        return self.positionals.items[0];
    }

    fn commandArgs(self: *const Options) []const []const u8 {
        if (self.positionals.items.len <= 1) return &.{};
        return self.positionals.items[1..];
    }
};

const ParseError = error{ MissingValue, UnknownFlag, OutOfMemory };

/// Parse the command-line arguments into Options. Flags may appear
/// before or after the command; the first positional is the command.
fn parseArgs(alloc: std.mem.Allocator, args: []const []const u8) ParseError!Options {
    var opts = Options{ .alloc = alloc, .positionals = std.ArrayList([]const u8).empty };
    errdefer opts.deinit();
    var i: usize = 0;
    while (i < args.len) : (i += 1) {
        const arg = args[i];
        if (std.mem.eql(u8, arg, "--json")) {
            opts.json = true;
        } else if (std.mem.eql(u8, arg, "--help") or std.mem.eql(u8, arg, "-h")) {
            opts.help = true;
        } else if (std.mem.eql(u8, arg, "--version") or std.mem.eql(u8, arg, "-v")) {
            opts.show_version = true;
        } else if (std.mem.eql(u8, arg, "--root")) {
            i += 1;
            if (i >= args.len) return error.MissingValue;
            opts.root = args[i];
        } else if (std.mem.startsWith(u8, arg, "--root=")) {
            opts.root = arg["--root=".len..];
        } else if (arg.len > 0 and arg[0] == '-') {
            return error.UnknownFlag;
        } else {
            try opts.positionals.append(alloc, arg);
        }
    }
    return opts;
}

/// Print an error message to the error buffer.
fn fail(err: *Out, comptime fmt: []const u8, args: anytype) !void {
    try err.print("error: ", .{});
    try err.print(fmt, args);
    try err.write("\n");
}

/// The known theme ids, as a comma-separated list for error messages.
fn knownThemeList() []const u8 {
    return "light, dark, sunset, ocean, forest";
}

/// Load a theme by id, reporting a clear error and returning null for an
/// unknown id. `err` receives the message; the caller picks the exit code.
fn loadThemeOrFail(
    store: *themes.Store,
    err: *Out,
    id: []const u8,
) !?themes.Theme {
    const theme = store.loadTheme(id) catch |load_err| {
        if (load_err == error.UnknownTheme) {
            try fail(err, "unknown theme '{s}' (known themes: {s})", .{ id, knownThemeList() });
            return null;
        }
        return load_err;
    };
    return theme;
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

/// `list`: every theme with its override count and coverage of the 27
/// semantic tokens. Must reproduce the Phase 4 figures:
/// dark 19/27 = 70%, ocean 14/27 = 52%, forest 14/27 = 52%,
/// sunset 11/27 = 41%, light 0/27 = 0%.
fn cmdList(store: *themes.Store, out: *Out, err: *Out, json: bool) u8 {
    var total_overrides: usize = 0;
    var counts: [themes.known_themes.len]usize = undefined;
    for (themes.known_themes, 0..) |def, i| {
        var theme = store.loadTheme(def.id) catch |load_err| {
            fail(err, "cannot load theme '{s}': {s}", .{ def.id, @errorName(load_err) }) catch {};
            return 1;
        };
        defer theme.deinit(store.alloc);
        counts[i] = theme.overrides.items.len;
        total_overrides += counts[i];
    }
    const total_slots = themes.known_themes.len * themes.semantic_token_total;
    const average = themes.coveragePercent(total_overrides, total_slots);
    if (json) {
        out.write("{\"themes\": [") catch return 1;
        for (themes.known_themes, 0..) |def, i| {
            if (i > 0) out.write(", ") catch return 1;
            out.write("{\"id\": ") catch return 1;
            jsonString(out, def.id) catch return 1;
            out.write(", \"name\": ") catch return 1;
            jsonString(out, def.name) catch return 1;
            out.print(", \"overrides\": {d}, \"total\": {d}, \"coverage\": {d}}}", .{
                counts[i],
                themes.semantic_token_total,
                themes.coveragePercent(counts[i], themes.semantic_token_total),
            }) catch return 1;
        }
        out.print("], \"average_coverage\": {d}}}\n", .{average}) catch return 1;
        return 0;
    }
    out.print("Prism themes ({d} semantic colour tokens)\n", .{themes.semantic_token_total}) catch return 1;
    out.write("ID      NAME    OVERRIDES  COVERAGE\n") catch return 1;
    for (themes.known_themes, 0..) |def, i| {
        out.pad(def.id, 8) catch return 1;
        out.pad(def.name, 8) catch return 1;
        out.print("{d}/{d}       {d}%\n", .{
            counts[i],
            themes.semantic_token_total,
            themes.coveragePercent(counts[i], themes.semantic_token_total),
        }) catch return 1;
    }
    out.print("Average coverage: {d}% ({d} of {d} token slots overridden)\n", .{
        average,
        total_overrides,
        total_slots,
    }) catch return 1;
    return 0;
}

/// `show <theme>`: every override in the theme — token path, raw value
/// as written in the theme file, and the resolved hex colour. The hex
/// comes from data/resolved-colors.json when the fixture has a row for
/// the theme; ocean and forest resolve through the primitives instead.
fn cmdShow(store: *themes.Store, out: *Out, err: *Out, theme_id: []const u8, json: bool) u8 {
    var theme = (loadThemeOrFail(store, err, theme_id) catch return 1) orelse return 2;
    defer theme.deinit(store.alloc);
    const coverage = theme.coverage();
    if (json) {
        out.write("{\"theme\": ") catch return 1;
        jsonString(out, theme.def.id) catch return 1;
        out.write(", \"name\": ") catch return 1;
        jsonString(out, theme.def.name) catch return 1;
        out.print(", \"overrides\": {d}, \"total\": {d}, \"coverage\": {d}, \"entries\": [", .{
            theme.overrides.items.len,
            themes.semantic_token_total,
            coverage,
        }) catch return 1;
        for (theme.overrides.items, 0..) |token, i| {
            if (i > 0) out.write(", ") catch return 1;
            const hex = store.resolvedHexFor(&theme, token.path) catch null;
            out.write("{\"path\": ") catch return 1;
            jsonString(out, token.path) catch return 1;
            out.write(", \"raw\": ") catch return 1;
            jsonString(out, token.raw) catch return 1;
            out.write(", \"resolved\": ") catch return 1;
            if (hex) |h| {
                jsonString(out, h) catch return 1;
            } else {
                out.write("null") catch return 1;
            }
            out.write("}") catch return 1;
        }
        out.write("]}\n") catch return 1;
        return 0;
    }
    out.print("Theme {s} ({s}) — {d} overrides ({d}% of {d} semantic tokens)\n", .{
        theme.def.id,
        theme.def.name,
        theme.overrides.items.len,
        coverage,
        themes.semantic_token_total,
    }) catch return 1;
    if (theme.overrides.items.len == 0) {
        out.write("(no overrides — light is the base theme)\n") catch return 1;
        return 0;
    }
    var width: usize = 0;
    for (theme.overrides.items) |token| {
        width = @max(width, token.path.len);
    }
    for (theme.overrides.items) |token| {
        const hex = store.resolvedHexFor(&theme, token.path) catch null;
        out.pad(token.path, width) catch return 1;
        out.print("  {s}  ->  {s}\n", .{ token.raw, hex orelse "(unresolved)" }) catch return 1;
    }
    return 0;
}

/// `diff <theme-a> <theme-b>`: the semantic tokens whose effective
/// colour differs between the two themes, with both resolved values.
fn cmdDiff(store: *themes.Store, out: *Out, err: *Out, a_id: []const u8, b_id: []const u8, json: bool) u8 {
    var a = (loadThemeOrFail(store, err, a_id) catch return 1) orelse return 2;
    defer a.deinit(store.alloc);
    var b = (loadThemeOrFail(store, err, b_id) catch return 1) orelse return 2;
    defer b.deinit(store.alloc);
    var a_eff = store.effectiveColors(&a) catch |e| {
        fail(err, "cannot resolve theme '{s}': {s}", .{ a_id, @errorName(e) }) catch {};
        return 1;
    };
    defer a_eff.deinit();
    var b_eff = store.effectiveColors(&b) catch |e| {
        fail(err, "cannot resolve theme '{s}': {s}", .{ b_id, @errorName(e) }) catch {};
        return 1;
    };
    defer b_eff.deinit();
    var diff = themes.diffEffective(store.alloc, store.base.items, &a_eff, &b_eff) catch return 1;
    defer diff.deinit(store.alloc);
    if (json) {
        out.write("{\"a\": ") catch return 1;
        jsonString(out, a_id) catch return 1;
        out.write(", \"b\": ") catch return 1;
        jsonString(out, b_id) catch return 1;
        out.print(", \"differing\": {d}, \"total\": {d}, \"entries\": [", .{
            diff.items.len,
            themes.semantic_token_total,
        }) catch return 1;
        for (diff.items, 0..) |entry, i| {
            if (i > 0) out.write(", ") catch return 1;
            out.write("{\"path\": ") catch return 1;
            jsonString(out, entry.path) catch return 1;
            out.write(", \"a\": ") catch return 1;
            jsonString(out, entry.a_hex) catch return 1;
            out.write(", \"b\": ") catch return 1;
            jsonString(out, entry.b_hex) catch return 1;
            out.write("}") catch return 1;
        }
        out.write("]}\n") catch return 1;
        return 0;
    }
    out.print("Diff {s} vs {s} — {d} of {d} tokens differ\n", .{
        a_id,
        b_id,
        diff.items.len,
        themes.semantic_token_total,
    }) catch return 1;
    if (diff.items.len == 0) {
        out.print("No tokens differ between {s} and {s}.\n", .{ a_id, b_id }) catch return 1;
        return 0;
    }
    var width: usize = 0;
    for (diff.items) |entry| {
        width = @max(width, entry.path.len);
    }
    for (diff.items) |entry| {
        out.pad(entry.path, width) catch return 1;
        out.print("  {s} {s}  ->  {s} {s}\n", .{ a_id, entry.a_hex, b_id, entry.b_hex }) catch return 1;
    }
    return 0;
}

/// `contrast <theme>`: compute the WCAG contrast ratio of all 34 pairs
/// from the theme's effective colours, report AA pass/fail, and — for
/// light, dark and sunset — compare each computed ratio with the
/// canonical data/contrast-table.json fixture (agreement within 0.01).
fn cmdContrast(store: *themes.Store, out: *Out, err: *Out, theme_id: []const u8) u8 {
    var theme = (loadThemeOrFail(store, err, theme_id) catch return 1) orelse return 2;
    defer theme.deinit(store.alloc);
    var effective = store.effectiveColors(&theme) catch |e| {
        fail(err, "cannot resolve theme '{s}': {s}", .{ theme_id, @errorName(e) }) catch {};
        return 1;
    };
    defer effective.deinit();
    const fixture_theme = resolved_mod.fixtureThemeIndex(theme_id);
    out.print("Contrast spot-check — {s} (AA threshold {d}:1; * = button label pair)\n", .{
        theme_id,
        contrast.aa_threshold,
    }) catch return 1;
    var pass_count: usize = 0;
    var label_pass: usize = 0;
    var label_total: usize = 0;
    var max_deviation: f64 = 0;
    var compared: usize = 0;
    var width: usize = 0;
    for (contrast.pairs) |pair| {
        const label_len = pair.fg.len + 4 + pair.bg.len;
        width = @max(width, label_len);
    }
    for (contrast.pairs) |pair| {
        const fg_dotted = themes.dashToDotted(store.alloc, pair.fg) catch return 1;
        const bg_dotted = themes.dashToDotted(store.alloc, pair.bg) catch return 1;
        const fg_hex = effective.get(fg_dotted) orelse {
            fail(err, "cannot resolve token '{s}' for theme '{s}'", .{ fg_dotted, theme_id }) catch {};
            return 1;
        };
        const bg_hex = effective.get(bg_dotted) orelse {
            fail(err, "cannot resolve token '{s}' for theme '{s}'", .{ bg_dotted, theme_id }) catch {};
            return 1;
        };
        const ratio = contrast.contrastRatioHex(fg_hex, bg_hex) catch |e| {
            fail(err, "cannot compute contrast for '{s}' on '{s}': {s}", .{ pair.fg, pair.bg, @errorName(e) }) catch {};
            return 1;
        };
        const passed = contrast.passesAa(ratio);
        if (passed) pass_count += 1;
        if (pair.button_label) {
            label_total += 1;
            if (passed) label_pass += 1;
        }
        var expected: ?f64 = null;
        if (fixture_theme) |ft| {
            expected = store.contrast_fixture.expectedRatio(ft, pair.fg, pair.bg);
            if (expected) |exp| {
                compared += 1;
                max_deviation = @max(max_deviation, @abs(ratio - exp));
            }
        }
        const marker: []const u8 = if (pair.button_label) "*" else " ";
        const pair_text = std.fmt.allocPrint(store.alloc, "{s} on {s}", .{ pair.fg, pair.bg }) catch return 1;
        out.print("{s} ", .{marker}) catch return 1;
        out.pad(pair_text, width) catch return 1;
        out.print("  {d:.4}  {s}  {s}\n", .{ ratio, if (passed) "PASS" else "FAIL", pair.intent }) catch return 1;
    }
    out.print("{d}/{d} pairs pass AA.\n", .{ pass_count, contrast.pairs.len }) catch return 1;
    out.print("Button label spot-check: {d}/{d} pass AA.\n", .{ label_pass, label_total }) catch return 1;
    if (fixture_theme != null) {
        const within = max_deviation <= 0.01;
        out.print("Fixture agreement (data/contrast-table.json): max deviation {d:.4} over {d} pairs — within 0.01: {s}\n", .{
            max_deviation,
            compared,
            if (within) "yes" else "no",
        }) catch return 1;
    } else {
        out.write("Fixture agreement: no fixture data for this theme (contrast-table.json covers light, dark, sunset only).\n") catch return 1;
    }
    return 0;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/// Run the CLI with the given arguments (excluding argv[0]). Writes
/// normal output to `out` and diagnostics to `err`; returns the process
/// exit code. main() flushes the buffers to the real stdout/stderr.
fn run(
    alloc: std.mem.Allocator,
    io: std.Io,
    args: []const []const u8,
    out: *Out,
    err: *Out,
    env_root: ?[]const u8,
) u8 {
    var opts = parseArgs(alloc, args) catch |parse_err| {
        switch (parse_err) {
            error.MissingValue => fail(err, "--root needs a directory argument", .{}) catch {},
            error.UnknownFlag => fail(err, "unknown flag (see --help)", .{}) catch {},
            error.OutOfMemory => {
                fail(err, "out of memory", .{}) catch {};
                return 1;
            },
        }
        return 2;
    };
    defer opts.deinit();

    if (opts.help) {
        out.write(usage_text) catch return 1;
        return 0;
    }
    if (opts.show_version) {
        out.print("prism-theme {s}\n", .{version}) catch return 1;
        return 0;
    }
    const command = opts.command() orelse {
        err.write(usage_text) catch {};
        return 2;
    };
    const cmd_args = opts.commandArgs();

    const root_path = root_mod.findRepoRoot(alloc, io, opts.root, env_root) catch |e| {
        fail(err, "cannot locate the repository root: {s}", .{@errorName(e)}) catch {};
        return 1;
    } orelse {
        fail(err, "cannot locate the repository root (looked for tokens/semantic/color.json above the working directory; use --root <dir> or set PRISM_ROOT)", .{}) catch {};
        return 1;
    };
    var store = themes.Store.load(alloc, io, root_path) catch |e| {
        fail(err, "cannot load theme data from '{s}': {s}", .{ root_path, @errorName(e) }) catch {};
        return 1;
    };
    defer store.deinit();

    if (std.mem.eql(u8, command, "list")) {
        if (cmd_args.len != 0) {
            fail(err, "list takes no arguments", .{}) catch {};
            return 2;
        }
        return cmdList(&store, out, err, opts.json);
    }
    if (std.mem.eql(u8, command, "show")) {
        if (cmd_args.len != 1) {
            fail(err, "show needs exactly one theme argument", .{}) catch {};
            return 2;
        }
        return cmdShow(&store, out, err, cmd_args[0], opts.json);
    }
    if (std.mem.eql(u8, command, "diff")) {
        if (cmd_args.len != 2) {
            fail(err, "diff needs exactly two theme arguments", .{}) catch {};
            return 2;
        }
        return cmdDiff(&store, out, err, cmd_args[0], cmd_args[1], opts.json);
    }
    if (std.mem.eql(u8, command, "contrast")) {
        if (cmd_args.len != 1) {
            fail(err, "contrast needs exactly one theme argument", .{}) catch {};
            return 2;
        }
        return cmdContrast(&store, out, err, cmd_args[0]);
    }
    if (std.mem.eql(u8, command, "help")) {
        out.write(usage_text) catch return 1;
        return 0;
    }
    fail(err, "unknown command '{s}' (see --help)", .{command}) catch {};
    return 2;
}

pub fn main(init: std.process.Init) u8 {
    const alloc = init.arena.allocator();
    const io = init.io;
    // Collect argv[1..] from the process arguments.
    var argv_list = std.ArrayList([]const u8).empty;
    var arg_it = std.process.Args.Iterator.init(init.minimal.args);
    _ = arg_it.next(); // argv[0], the program name.
    while (arg_it.next()) |arg| {
        argv_list.append(alloc, arg) catch {
            std.Io.File.stderr().writeStreamingAll(io, "error: out of memory\n") catch {};
            return 1;
        };
    }
    defer argv_list.deinit(alloc);
    var out = Out.init(alloc);
    defer out.deinit();
    var err = Out.init(alloc);
    defer err.deinit();
    const env_root = init.environ_map.get("PRISM_ROOT");
    const code = run(alloc, io, argv_list.items, &out, &err, env_root);
    out.flushTo(std.Io.File.stdout(), io);
    err.flushTo(std.Io.File.stderr(), io);
    return code;
}

/// Build a real Io for tests. Single-threaded blocking IO is enough for
/// reading a few small JSON files.
fn testIo(alloc: std.mem.Allocator) std.Io.Threaded {
    return .init(alloc, .{});
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test "parseArgs separates flags, command and positionals" {
    const alloc = std.testing.allocator;
    var opts = try parseArgs(alloc, &.{ "list", "--json" });
    defer opts.deinit();
    try std.testing.expect(opts.json);
    try std.testing.expectEqualStrings("list", opts.command().?);
    try std.testing.expectEqual(@as(usize, 0), opts.commandArgs().len);

    var opts2 = try parseArgs(alloc, &.{ "--root", "/tmp", "show", "dark" });
    defer opts2.deinit();
    try std.testing.expectEqualStrings("/tmp", opts2.root.?);
    try std.testing.expectEqualStrings("show", opts2.command().?);
    try std.testing.expectEqualStrings("dark", opts2.commandArgs()[0]);

    var opts3 = try parseArgs(alloc, &.{ "--root=/tmp", "--json", "diff", "dark", "sunset" });
    defer opts3.deinit();
    try std.testing.expectEqualStrings("/tmp", opts3.root.?);
    try std.testing.expectEqual(@as(usize, 2), opts3.commandArgs().len);

    try std.testing.expectError(error.UnknownFlag, parseArgs(alloc, &.{"--nope"}));
    try std.testing.expectError(error.MissingValue, parseArgs(alloc, &.{"--root"}));
}

test "jsonString escapes quotes, backslashes and control characters" {
    const alloc = std.testing.allocator;
    var out = Out.init(alloc);
    defer out.deinit();
    try jsonString(&out, "a\"b\\c\nd");
    try std.testing.expectEqualStrings("\"a\\\"b\\\\c\\nd\"", out.buf.items);
}

test "Out.pad pads to the requested width and never truncates" {
    const alloc = std.testing.allocator;
    var out = Out.init(alloc);
    defer out.deinit();
    try out.pad("ab", 5);
    try out.pad("abcdef", 5);
    try std.testing.expectEqualStrings("ab   abcdef", out.buf.items);
}

test "run list reports the Phase 4 coverage figures" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    var out = Out.init(a);
    var err = Out.init(a);
    const code = run(a, io, &.{"list"}, &out, &err, null);
    try std.testing.expectEqual(@as(u8, 0), code);
    try std.testing.expect(std.mem.indexOf(u8, out.buf.items, "19/27") != null);
    try std.testing.expect(std.mem.indexOf(u8, out.buf.items, "70%") != null);
    try std.testing.expect(std.mem.indexOf(u8, out.buf.items, "52%") != null);
    try std.testing.expect(std.mem.indexOf(u8, out.buf.items, "41%") != null);
    try std.testing.expect(std.mem.indexOf(u8, out.buf.items, "0/27") != null);
}

test "run rejects an unknown theme with exit code 2" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    var out = Out.init(a);
    var err = Out.init(a);
    const code = run(a, io, &.{ "show", "midnight" }, &out, &err, null);
    try std.testing.expectEqual(@as(u8, 2), code);
    try std.testing.expect(std.mem.indexOf(u8, err.buf.items, "unknown theme 'midnight'") != null);
}

test "run with no command prints usage and exits 2" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    var out = Out.init(a);
    var err = Out.init(a);
    const code = run(a, io, &.{}, &out, &err, null);
    try std.testing.expectEqual(@as(u8, 2), code);
    try std.testing.expect(std.mem.indexOf(u8, err.buf.items, "Usage:") != null);
}

test "run contrast dark passes AA and agrees with the fixture" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded: std.Io.Threaded = .init(alloc, .{});
    defer threaded.deinit();
    const io = threaded.io();
    var out = Out.init(a);
    var err = Out.init(a);
    const code = run(a, io, &.{ "contrast", "dark" }, &out, &err, null);
    try std.testing.expectEqual(@as(u8, 0), code);
    try std.testing.expect(std.mem.indexOf(u8, out.buf.items, "34/34 pairs pass AA.") != null);
    try std.testing.expect(std.mem.indexOf(u8, out.buf.items, "Button label spot-check: 6/6 pass AA.") != null);
    try std.testing.expect(std.mem.indexOf(u8, out.buf.items, "within 0.01: yes") != null);
    // The dark primary button label ratio is 9.6702 in the fixture.
    try std.testing.expect(std.mem.indexOf(u8, out.buf.items, "9.6702") != null);
}
