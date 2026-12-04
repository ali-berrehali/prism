# Prism contrast guardrail — C evaluator (prism-guard)
#
# Builds the native guardrail library and CLI from scratch:
#   make        build the prism-guard CLI into build/
#   make test   build and run the C test harness
#   make clean  remove build/
#
# Compiler: gcc 13.3, C11, -Wall -Wextra -Werror (no warnings allowed),
# linked against libm for pow/fabs/strtod.

CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -Iinclude
LDFLAGS := -lm

BUILD_DIR := build
LIB_SRC := src/guard.c
LIB_OBJ := $(BUILD_DIR)/guard.o
CLI_SRC := src/main.c
CLI_OBJ := $(BUILD_DIR)/main.o
TEST_SRC := tests/test_guard.c
TEST_OBJ := $(BUILD_DIR)/test_guard.o

CLI := $(BUILD_DIR)/prism-guard
TEST_BIN := $(BUILD_DIR)/test_guard

.PHONY: all test clean

all: $(CLI)

$(CLI): $(LIB_OBJ) $(CLI_OBJ)
	$(CC) $(CFLAGS) -o $@ $(LIB_OBJ) $(CLI_OBJ) $(LDFLAGS)

$(TEST_BIN): $(LIB_OBJ) $(TEST_OBJ)
	$(CC) $(CFLAGS) -o $@ $(LIB_OBJ) $(TEST_OBJ) $(LDFLAGS)

test: $(TEST_BIN)
	./$(TEST_BIN)

$(BUILD_DIR)/%.o: src/%.c include/prism/guard.h | $(BUILD_DIR)
	$(CC) $(CFLAGS) -c $< -o $@

$(BUILD_DIR)/%.o: tests/%.c include/prism/guard.h | $(BUILD_DIR)
	$(CC) $(CFLAGS) -c $< -o $@

$(BUILD_DIR):
	mkdir -p $(BUILD_DIR)

clean:
	rm -rf $(BUILD_DIR)
