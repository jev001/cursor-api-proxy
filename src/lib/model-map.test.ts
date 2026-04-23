import { describe, expect, it } from "vitest";

import {
  getAnthropicModelAliases,
  parseCustomModelMap,
  resolveToCursorModel,
} from "./model-map.js";

describe("parseCustomModelMap", () => {
  it("returns empty for undefined/blank", () => {
    expect(parseCustomModelMap(undefined)).toEqual({});
    expect(parseCustomModelMap("   ")).toEqual({});
  });

  it("parses JSON object with trimmed keys and values", () => {
    expect(
      parseCustomModelMap(`{ "My-Model": " opus-4.6 ", "x": "sonnet-4.6" }`),
    ).toEqual({ "my-model": "opus-4.6", x: "sonnet-4.6" });
  });

  it("parses comma-separated k=v pairs", () => {
    expect(parseCustomModelMap("a=opus-4.6,b=sonnet-4.6")).toEqual({
      a: "opus-4.6",
      b: "sonnet-4.6",
    });
  });
});

describe("resolveToCursorModel", () => {
  it("prefers custom over built-in", () => {
    expect(
      resolveToCursorModel("claude-opus-4-6", { "claude-opus-4-6": "sonnet-4.6" }),
    ).toBe("sonnet-4.6");
  });

  it("falls back to built-in when no custom match", () => {
    expect(resolveToCursorModel("claude-opus-4-6", { other: "x" })).toBe(
      "opus-4.6",
    );
  });
});

describe("getAnthropicModelAliases", () => {
  it("omits built-in when custom defines the same id", () => {
    const out = getAnthropicModelAliases(
      ["opus-4.6", "sonnet-4.6"],
      { "claude-opus-4-6": "sonnet-4.6" },
    );
    const opusEntry = out.find((e) => e.id === "claude-opus-4-6");
    expect(opusEntry).toBeDefined();
    expect(opusEntry?.name).toBe("claude-opus-4-6");
    const builtinName = out.find(
      (e) => e.id === "claude-opus-4-6" && e.name === "Claude 4.6 Opus",
    );
    expect(builtinName).toBeUndefined();
  });
});
