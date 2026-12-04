// root.zig — locate the Prism repository root from anywhere.
//
// prism-theme reads the real token files under the repository root
// (tokens/semantic/color.json and friends). The user may run the binary
// from any directory, so the root is discovered in this order:
//
//   1. an explicit --root path on the command line,
//   2. the PRISM_ROOT environment variable,
//   3. walking up from the current working directory until a directory
//      containing tokens/semantic/color.json is found.
//
// Clean-room implementation written for Prism. No third-party code.
const std = @import("std");

/// Marker file, relative to the repository root, that proves a directory
/// is the Prism repository root.
pub const marker_file = "tokens/semantic/color.json";

/// Find the repository root. `explicit` is the --root value, `env_root`
/// is the PRISM_ROOT value (both already resolved by the caller, or
/// null). Returns null when no root can be found. The returned path is
/// owned by `alloc`.
pub fn findRepoRoot(
    alloc: std.mem.Allocator,
    io: std.Io,
    explicit: ?[]const u8,
    env_root: ?[]const u8,
) !?[]const u8 {
    if (explicit) |path| {
        return try alloc.dupe(u8, path);
    }
    if (env_root) |path| {
        return try alloc.dupe(u8, path);
    }
    const cwd = try std.process.currentPathAlloc(io, alloc);
    var dir: ?[]const u8 = cwd;
    var steps: u8 = 0;
    while (dir) |current| {
        if (steps >= 10) break;
        steps += 1;
        const candidate = try std.fs.path.join(alloc, &.{ current, marker_file });
        _ = std.Io.Dir.cwd().statFile(io, candidate, .{}) catch {
            dir = std.fs.path.dirname(current);
            continue;
        };
        return try alloc.dupe(u8, current);
    }
    return null;
}

/// Join a repository-root-relative path onto a root, for example
/// join(root, "tokens/themes/sunset.json").
pub fn joinRoot(alloc: std.mem.Allocator, root: []const u8, rel: []const u8) ![]const u8 {
    return std.fs.path.join(alloc, &.{ root, rel });
}

/// Build a real Io for tests. Single-threaded blocking IO is enough for
/// reading a few small JSON files.
fn testIo(alloc: std.mem.Allocator) std.Io.Threaded {
    return .init(alloc, .{});
}

test "findRepoRoot discovers the real repository root" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded = testIo(a);
    defer threaded.deinit();
    const io = threaded.io();
    const root = try findRepoRoot(a, io, null, null);
    try std.testing.expect(root != null);
    const marker = try std.fs.path.join(a, &.{ root.?, marker_file });
    // The marker file must really exist at the discovered root.
    _ = try std.Io.Dir.cwd().statFile(io, marker, .{});
}

test "findRepoRoot honours an explicit path" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded = testIo(a);
    defer threaded.deinit();
    const io = threaded.io();
    const root = try findRepoRoot(a, io, "/tmp", null);
    try std.testing.expectEqualStrings("/tmp", root.?);
}

test "findRepoRoot honours the environment value" {
    const alloc = std.testing.allocator;
    var arena = std.heap.ArenaAllocator.init(alloc);
    defer arena.deinit();
    const a = arena.allocator();
    var threaded = testIo(a);
    defer threaded.deinit();
    const io = threaded.io();
    const root = try findRepoRoot(a, io, null, "/tmp");
    try std.testing.expectEqualStrings("/tmp", root.?);
}
