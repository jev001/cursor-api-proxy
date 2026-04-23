import * as fs from "node:fs";

/**
 * Maps Anthropic/Claude Code model names to Cursor CLI model IDs
 * so clients like Claude Code can send "claude-opus-4-6" and the proxy uses "opus-4.6".
 */

/**
 * Parse custom `request model id` → `Cursor CLI model id` from env or a JSON file.
 * - JSON object: `{"my-model":"opus-4.6","x":"sonnet-4.6"}` (extra whitespace allowed)
 * - Comma-separated pairs: `my-model=opus-4.6,x=sonnet-4.6` (first `=` splits key/value)
 * Keys are normalized to lowercase for lookup; values are trimmed.
 */
export function parseCustomModelMap(raw: string | undefined): Record<string, string> {
  if (!raw?.trim()) return {};
  const s = raw.trim();
  if (s.startsWith("{")) {
    try {
      const obj = JSON.parse(s) as unknown;
      if (obj == null || typeof obj !== "object" || Array.isArray(obj)) return {};
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        if (typeof v !== "string") continue;
        const key = k.trim().toLowerCase();
        const val = v.trim();
        if (key && val) out[key] = val;
      }
      return out;
    } catch {
      return {};
    }
  }
  const out: Record<string, string> = {};
  for (const part of s.split(",")) {
    const t = part.trim();
    if (!t) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    const key = t.slice(0, eq).trim().toLowerCase();
    const val = t.slice(eq + 1).trim();
    if (key && val) out[key] = val;
  }
  return out;
}

/** Read and parse a UTF-8 file; missing/invalid file yields `{}`. */
export function loadCustomModelMapFile(absolutePath: string): Record<string, string> {
  try {
    if (!absolutePath || !fs.existsSync(absolutePath)) return {};
    return parseCustomModelMap(fs.readFileSync(absolutePath, "utf-8"));
  } catch {
    return {};
  }
}

/** Anthropic-style model name (any case) -> Cursor CLI model id */
const ANTHROPIC_TO_CURSOR: Record<string, string> = {
  // Claude 4.6
  "claude-opus-4-6": "opus-4.6",
  "claude-opus-4.6": "opus-4.6",
  "claude-sonnet-4-6": "sonnet-4.6",
  "claude-sonnet-4.6": "sonnet-4.6",
  // Claude 4.5
  "claude-opus-4-5": "opus-4.5",
  "claude-opus-4.5": "opus-4.5",
  "claude-sonnet-4-5": "sonnet-4.5",
  "claude-sonnet-4.5": "sonnet-4.5",
  // Generic 4.x (prefer 4.6)
  "claude-opus-4": "opus-4.6",
  "claude-sonnet-4": "sonnet-4.6",
  // Haiku (Cursor has no Haiku; map to Sonnet)
  "claude-haiku-4-5-20251001": "sonnet-4.5",
  "claude-haiku-4-5": "sonnet-4.5",
  "claude-haiku-4-6": "sonnet-4.6",
  "claude-haiku-4": "sonnet-4.5",
  // Thinking variants (if client sends them)
  "claude-opus-4-6-thinking": "opus-4.6-thinking",
  "claude-sonnet-4-6-thinking": "sonnet-4.6-thinking",
  "claude-opus-4-5-thinking": "opus-4.5-thinking",
  "claude-sonnet-4-5-thinking": "sonnet-4.5-thinking",
};

/** Cursor IDs we want to expose under Anthropic-style names in GET /v1/models */
const CURSOR_TO_ANTHROPIC_ALIAS: Array<{ cursorId: string; anthropicId: string; name: string }> = [
  { cursorId: "opus-4.6", anthropicId: "claude-opus-4-6", name: "Claude 4.6 Opus" },
  { cursorId: "opus-4.6-thinking", anthropicId: "claude-opus-4-6-thinking", name: "Claude 4.6 Opus (Thinking)" },
  { cursorId: "sonnet-4.6", anthropicId: "claude-sonnet-4-6", name: "Claude 4.6 Sonnet" },
  { cursorId: "sonnet-4.6-thinking", anthropicId: "claude-sonnet-4-6-thinking", name: "Claude 4.6 Sonnet (Thinking)" },
  { cursorId: "opus-4.5", anthropicId: "claude-opus-4-5", name: "Claude 4.5 Opus" },
  { cursorId: "opus-4.5-thinking", anthropicId: "claude-opus-4-5-thinking", name: "Claude 4.5 Opus (Thinking)" },
  { cursorId: "sonnet-4.5", anthropicId: "claude-sonnet-4-5", name: "Claude 4.5 Sonnet" },
  { cursorId: "sonnet-4.5-thinking", anthropicId: "claude-sonnet-4-5-thinking", name: "Claude 4.5 Sonnet (Thinking)" },
];

/**
 * Resolve a requested model (e.g. from the client) to the Cursor CLI model ID.
 * Custom map (if any) is applied first, then the built-in Anthropic→Cursor table; otherwise the trimmed request is returned.
 */
export function resolveToCursorModel(
  requested: string | undefined,
  customMap?: Record<string, string>,
): string | undefined {
  if (!requested || !requested.trim()) return undefined;
  const key = requested.trim().toLowerCase();
  if (customMap) {
    const c = customMap[key];
    if (c) return c.trim() || undefined;
  }
  return ANTHROPIC_TO_CURSOR[key] ?? requested.trim();
}

/**
 * Return extra model list entries for GET /v1/models so clients like Claude Code
 * see Anthropic-style ids (e.g. claude-opus-4-6) when those Cursor models are available.
 * Custom entries (same id as a built-in alias) replace the built-in row so the list matches `resolveToCursorModel`.
 */
export function getAnthropicModelAliases(
  availableCursorIds: string[],
  customMap?: Record<string, string>,
): Array<{ id: string; name: string }> {
  const set = new Set(availableCursorIds);
  const customKeys = new Set(
    customMap ? Object.keys(customMap).map((k) => k.toLowerCase()) : [],
  );

  const fromBuiltin = CURSOR_TO_ANTHROPIC_ALIAS.filter(
    (a) => set.has(a.cursorId) && !customKeys.has(a.anthropicId.toLowerCase()),
  ).map((a) => ({ id: a.anthropicId, name: a.name }));

  if (!customMap) return fromBuiltin;

  const fromCustom: Array<{ id: string; name: string }> = [];
  for (const [reqKey, cursorId] of Object.entries(customMap)) {
    if (!set.has(cursorId)) continue;
    fromCustom.push({ id: reqKey, name: reqKey });
  }

  return [...fromBuiltin, ...fromCustom];
}
