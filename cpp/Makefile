# Makefile — build the Prism C++ contrast library and CLI.
#
#   make          Build the prism-contrast CLI (build/prism-contrast).
#   make test     Build and run the test suite (build/test_contrast).
#   make clean    Remove the build/ directory.
#
# Compiler: g++ 13.3, C++17, -Wall -Wextra, no warnings tolerated.
# The library is header + sources under include/ and src/; the CLI is
# src/main.cpp and the tests are tests/test_contrast.cpp. Data fixtures
# live in ../data (resolved-colors.json, contrast-table.json) and are
# read at run time, never compiled in.

CXX ?= g++
CXXFLAGS ?= -std=c++17 -Wall -Wextra -O2

# Keep dependency files so a header edit rebuilds what includes it.
DEPFLAGS = -MMD -MP

BUILD_DIR := build
INCLUDE_DIR := include

LIB_SOURCES := src/contrast.cpp src/json.cpp
LIB_OBJECTS := $(LIB_SOURCES:src/%.cpp=$(BUILD_DIR)/%.o)
CLI_OBJECTS := $(BUILD_DIR)/main.o $(LIB_OBJECTS)
TEST_OBJECTS := $(BUILD_DIR)/test_contrast.o $(LIB_OBJECTS)

CLI := $(BUILD_DIR)/prism-contrast
TEST_BIN := $(BUILD_DIR)/test_contrast

# The data directory, relative to this Makefile (cpp/). The test binary
# is run from here, so ../data is the repo's data/ directory.
DATA_DIR := ../data

.PHONY: all test clean

all: $(CLI)

$(CLI): $(CLI_OBJECTS)
	$(CXX) $(CXXFLAGS) $(CLI_OBJECTS) -o $@

$(TEST_BIN): $(TEST_OBJECTS)
	$(CXX) $(CXXFLAGS) $(TEST_OBJECTS) -o $@

$(BUILD_DIR)/%.o: src/%.cpp
	@mkdir -p $(BUILD_DIR)
	$(CXX) $(CXXFLAGS) $(DEPFLAGS) -I$(INCLUDE_DIR) -c $< -o $@

$(BUILD_DIR)/test_contrast.o: tests/test_contrast.cpp
	@mkdir -p $(BUILD_DIR)
	$(CXX) $(CXXFLAGS) $(DEPFLAGS) -I$(INCLUDE_DIR) -c $< -o $@

test: $(TEST_BIN) $(CLI)
	./$(TEST_BIN) $(DATA_DIR)

clean:
	rm -rf $(BUILD_DIR)

-include $(LIB_OBJECTS:.o=.d) $(BUILD_DIR)/main.d $(BUILD_DIR)/test_contrast.d
