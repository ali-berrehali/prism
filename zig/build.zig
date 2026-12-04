// build.zig — build script for prism-theme, the Prism theme inspector CLI.
//
// `zig build`          builds zig-out/bin/prism-theme
// `zig build test`     runs the unit tests in src/*.zig
// `./zig-out/bin/prism-theme list`  runs the CLI
const std = @import("std");

pub fn build(b: *std.Build) void {
    const target = b.standardTargetOptions(.{});
    const optimize = b.standardOptimizeOption(.{});

    const exe_mod = b.createModule(.{
        .root_source_file = b.path("src/main.zig"),
        .target = target,
        .optimize = optimize,
    });
    const exe = b.addExecutable(.{
        .name = "prism-theme",
        .root_module = exe_mod,
    });
    b.installArtifact(exe);

    const run_cmd = b.addRunArtifact(exe);
    run_cmd.step.dependOn(b.getInstallStep());
    // Note: Zig 0.17 removed Build.args, so `zig build run` cannot forward
    // extra arguments; run the installed binary directly for arguments:
    //   ./zig-out/bin/prism-theme list
    const run_step = b.step("run", "Run prism-theme");
    run_step.dependOn(&run_cmd.step);

    const test_mod = b.createModule(.{
        .root_source_file = b.path("src/main.zig"),
        .target = target,
        .optimize = optimize,
    });
    const unit_tests = b.addTest(.{
        .root_module = test_mod,
    });
    const run_unit_tests = b.addRunArtifact(unit_tests);
    const test_step = b.step("test", "Run unit tests");
    test_step.dependOn(&run_unit_tests.step);
}
