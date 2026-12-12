import type { BuiltinPluginDefinition } from "../types.js";

/**
 * Mofli desktop client ships completely plugin-free to stay lightweight and clean.
 * Official and community plugins live in standalone repositories and are installed
 * on demand from the Mofli official community (one-click web-to-desktop install)
 * or by importing a `.mofli-plugin.json` package.
 */
export const BUILTIN_PLUGINS: readonly BuiltinPluginDefinition[] = [];
