// tokens.zig — DTCG token parsing and "{reference}" resolution for Prism.
//
// A DTCG token file is a JSON document of nested objects. Groups are plain
// objects; a leaf token is an object carrying "$type" and "$value". Keys
// starting with "$" (such as "$description") are metadata, not tokens.
//
// This module knows nothing about themes or the command line: it turns a
// JSON document into a flat, path-sorted list of tokens, and it resolves
// "{dotted.path}" references against a lookup table, following chains
// until a concrete value (a hex colour for colour tokens) is reached.
//
// Clean-room implementation written for Prism. No third-party code.
const std = @import("std");

/// A single flattened design token: its dotted path (for example
/// "color.text.default") and its raw value exactly as written in the
/// source JSON (a hex colour such as "#0f172a", or a reference such as
/// "{color.neutral.900}").
pub const Token = struct {
    path: []const u8,
    raw: []const u8,
    type_name: []const u8,
};

pub const TokenList = std.ArrayList(Token);

/// A read-only lookup table over a flat token list, used when resolving
/// references. Token lists here are small (tens of entries), so a linear
/// scan is fast enough and keeps the code simple and allocation-free.
pub const TokenTable = struct {
    tokens: []const Token,

    pub fn get(self: TokenTable, path: []const u8) ?[]const u8 {
        for (self.tokens) |token| {
            if (std.mem.eql(u8, token.path, path)) return token.raw;
        }
        return null;
    }

    pub fn contains(self: TokenTable, path: []const u8) bool {
        return self.get(path) != null;
    }
};

/// Sort tokens by dotted path so every output is deterministic regardless
/// of the order objects appear in the source JSON.
pub fn sortTokens(tokens: []Token) void {
    std.mem.sort(Token, tokens, {}, lessThanPath);
}

fn lessThanPath(_: void, a: Token, b: Token) bool {
    return std.mem.order(u8, a.path, b.path) == .lt;
}

/// Render a "$value" JSON value as text. Colour tokens always carry a
/// string, but dimension tokens may carry numbers, so those are formatted
/// rather than rejected.
fn valueToString(alloc: std.mem.Allocator, value: std.json.Value) ![]const u8 {
    return switch (value) {
        .string => |s| try alloc.dupe(u8, s),
        .integer => |i| try std.fmt.allocPrint(alloc, "{d}", .{i}),
        .float => |f| try std.fmt.allocPrint(alloc, "{d}", .{f}),
        .bool => |b| try alloc.dupe(u8, if (b) "true" else "false"),
        else => try alloc.dupe(u8, ""),
    };
}

/// Flatten one parsed JSON value into `out`. Object keys starting with
/// "$" are metadata and are skipped. An object carrying a "$value" member
/// is a leaf token; any other object is a group to recurse into.
/// Non-object values cannot be tokens and are ignored.
pub fn flattenValue(
    alloc: std.mem.Allocator,
    value: std.json.Value,
    prefix: []const u8,
    out: *TokenList,
) !void {
    if (value != .object) return;
    var it = value.object.iterator();
    while (it.next()) |entry| {
        const key = entry.key_ptr.*;
        if (key.len > 0 and key[0] == '$') continue;
        const child = entry.value_ptr.*;
        const path = if (prefix.len == 0)
            try alloc.dupe(u8, key)
        else
            try std.fmt.allocPrint(alloc, "{s}.{s}", .{ prefix, key });
        if (child == .object) {
            if (child.object.get("$value")) |raw_value| {
                const raw = try valueToString(alloc, raw_value);
                const type_name = if (child.object.get("$type")) |t|
                    if (t == .string) try alloc.dupe(u8, t.string) else try alloc.dupe(u8, "unknown")
                else
                    try alloc.dupe(u8, "unknown");
                try out.append(alloc, .{ .path = path, .raw = raw, .type_name = type_name });
                continue;
            }
        }
        if (child == .object) {
            try flattenValue(alloc, child, path, out);
        }
    }
}

/// Parse a JSON document held in memory and flatten it into a sorted
/// token list. Returned tokens are owned by `alloc` (an arena allocator
/// is the natural fit for a short-lived CLI run).
pub fn parseTokens(alloc: std.mem.Allocator, json_text: []const u8) !TokenList {
    var parsed = try std.json.parseFromSlice(std.json.Value, alloc, json_text, .{});
    defer parsed.deinit();
    var out: TokenList = .empty;
    try flattenValue(alloc, parsed.value, "", &out);
    sortTokens(out.items);
    return out;
}

/// Read a token JSON file from disk and flatten it into a sorted list.
pub fn loadTokens(alloc: std.mem.Allocator, io: std.Io, path: []const u8) !TokenList {
    const text = try std.Io.Dir.cwd().readFileAlloc(io, path, alloc, .limited(16 * 1024 * 1024));
    return parseTokens(alloc, text);
}

/// True when `raw` is exactly one "{dotted.path}" reference and nothing else.
pub fn isReference(raw: []const u8) bool {
    return raw.len > 2 and raw[0] == '{' and raw[raw.len - 1] == '}';
}

/// The dotted path inside a "{...}" reference. Only call when
/// isReference(raw) is true.
pub fn referencePath(raw: []const u8) []const u8 {
    return raw[1 .. raw.len - 1];
}

/// Resolve a raw token value to a concrete value (a hex colour for colour
/// tokens) by following "{...}" references through `lookup`. References
/// may chain: a semantic token may point at another semantic token which
/// points at a primitive. A reference that cannot be resolved, or a
/// reference cycle (more than ten hops), resolves to null instead of
/// looping forever. A value that is not a reference is returned as-is.
pub fn resolveValue(raw: []const u8, lookup: TokenTable) ?[]const u8 {
    var current = raw;
    var hops: u8 = 0;
    while (isReference(current)) {
        if (hops >= 10) return null;
        hops += 1;
        const next = lookup.get(referencePath(current)) orelse return null;
        current = next;
    }
    return current;
}

/// Resolve every token in `tokens` against `lookup`, returning a new list
/// whose values are the resolved ones. A token whose value cannot be
/// resolved keeps its raw (unresolved) value, so the caller can spot it
/// with isReference.
pub fn resolveAll(
    alloc: std.mem.Allocator,
    tokens: []const Token,
    lookup: TokenTable,
) !TokenList {
    var out: TokenList = .empty;
    for (tokens) |token| {
        const resolved = resolveValue(token.raw, lookup) orelse token.raw;
        try out.append(alloc, .{
            .path = try alloc.dupe(u8, token.path),
            .raw = resolved,
            .type_name = try alloc.dupe(u8, token.type_name),
        });
    }
    sortTokens(out.items);
    return out;
}

/// Free a token list produced by parseTokens, loadTokens or resolveAll,
/// including every token's owned strings. Lists that merely borrow
/// token slices (such as the combined lookup table) must not use this.
pub fn deinitTokenList(alloc: std.mem.Allocator, list: *TokenList) void {
    for (list.items) |token| {
        alloc.free(token.path);
        alloc.free(token.raw);
        alloc.free(token.type_name);
    }
    list.deinit(alloc);
}

/// Count how many tokens in `tokens` are still unresolved references.
pub fn countUnresolved(tokens: []const Token) usize {
    var count: usize = 0;
    for (tokens) |token| {
        if (isReference(token.raw)) count += 1;
    }
    return count;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

const fixture_json =
    \\{
    \\  "$description": "A tiny fixture, not a real token file.",
    \\  "color": {
    \\    "text": {
    \\      "default": { "$type": "color", "$value": "{color.neutral.900}" },
    \\      "muted": { "$type": "color", "$value": "{color.neutral.600}" }
    \\    },
    \\    "surface": {
    \\      "default": { "$type": "color", "$value": "#ffffff" }
    \\    }
    \\  }
    \\}
;

test "parseTokens flattens nested groups and skips metadata keys" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var tokens = try parseTokens(a, fixture_json);
    defer deinitTokenList(a, &tokens);
    try std.testing.expectEqual(@as(usize, 3), tokens.items.len);
    // Sorted by path.
    try std.testing.expectEqualStrings("color.surface.default", tokens.items[0].path);
    try std.testing.expectEqualStrings("#ffffff", tokens.items[0].raw);
    try std.testing.expectEqualStrings("color.text.default", tokens.items[1].path);
    try std.testing.expectEqualStrings("{color.neutral.900}", tokens.items[1].raw);
    try std.testing.expectEqualStrings("color", tokens.items[1].type_name);
    try std.testing.expectEqualStrings("color.text.muted", tokens.items[2].path);
}

test "isReference and referencePath" {
    try std.testing.expect(isReference("{color.neutral.900}"));
    try std.testing.expect(!isReference("#0f172a"));
    try std.testing.expect(!isReference("{}"));
    try std.testing.expect(!isReference("{unclosed"));
    try std.testing.expectEqualStrings("color.neutral.900", referencePath("{color.neutral.900}"));
}

test "resolveValue follows a chain of references" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var tokens = try parseTokens(a, fixture_json);
    defer deinitTokenList(a, &tokens);
    const primitives = [_]Token{
        .{ .path = "color.neutral.900", .raw = "#0f172a", .type_name = "color" },
        .{ .path = "color.neutral.600", .raw = "#475569", .type_name = "color" },
    };
    // The lookup is the primitive tokens plus the semantic tokens, so a
    // semantic token may resolve through another semantic token.
    var combined = std.ArrayList(Token).empty;
    defer combined.deinit(a);
    try combined.appendSlice(a, &primitives);
    try combined.appendSlice(a, tokens.items);
    const lookup = TokenTable{ .tokens = combined.items };
    try std.testing.expectEqualStrings("#0f172a", resolveValue("{color.text.default}", lookup).?);
    try std.testing.expectEqualStrings("#475569", resolveValue("{color.text.muted}", lookup).?);
    try std.testing.expectEqualStrings("#ffffff", resolveValue("#ffffff", lookup).?);
    try std.testing.expect(resolveValue("{color.nope.100}", lookup) == null);
}

test "resolveValue stops on a reference cycle" {
    const cyclic = [_]Token{
        .{ .path = "color.a", .raw = "{color.b}", .type_name = "color" },
        .{ .path = "color.b", .raw = "{color.a}", .type_name = "color" },
    };
    const lookup = TokenTable{ .tokens = &cyclic };
    try std.testing.expect(resolveValue("{color.a}", lookup) == null);
}

test "resolveAll resolves a list and counts the unresolved" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var tokens = try parseTokens(a, fixture_json);
    defer deinitTokenList(a, &tokens);
    const primitives = [_]Token{
        .{ .path = "color.neutral.900", .raw = "#0f172a", .type_name = "color" },
    };
    const lookup = TokenTable{ .tokens = &primitives };
    var resolved = try resolveAll(a, tokens.items, lookup);
    defer deinitTokenList(a, &resolved);
    // text.default resolves through the primitive; text.muted cannot
    // (neutral.600 is not in this lookup) and keeps its raw reference.
    try std.testing.expectEqualStrings("#0f172a", resolved.items[1].raw);
    try std.testing.expectEqual(@as(usize, 1), countUnresolved(resolved.items));
}
