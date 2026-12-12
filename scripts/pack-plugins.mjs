#!/usr/bin/env node
/**
 * Standalone Mofli Deskpet Plugin Packager & Validator
 *
 * Scans `plugins/<plugin-id>/` (or specific plugin IDs passed as CLI args),
 * validates manifest schema + ESM entry syntax, and writes independently
 * distributable `.mofli-plugin.json` release packages + `registry.json`
 * into `dist-plugins/`.
 *
 * Usage:
 *   npm run plugins:pack
 *   npm run plugins:pack -- mofli.health-buddy mofli.pomodoro-focus
 */
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const PLUGINS_DIR = path.join(ROOT_DIR, "plugins");
const OUT_DIR = path.join(ROOT_DIR, "dist-plugins");

const VALID_PERMISSIONS = new Set([
  "pet:perform",
  "pet:observe",
  "overlay:render",
  "storage:local",
  "timer:schedule",
  "gateway:route",
  "system:clipboard",
  "system:config-assist",
]);

const VALID_CATEGORIES = new Set(["work", "health", "fun", "dev", "other"]);
const VALID_ID_RE = /^[a-z0-9][a-z0-9._-]{1,62}$/i;
const MAX_ENTRY_BYTES = 512 * 1024;

function fail(msg) {
  console.error(`\x1b[31m[plugins:pack] ERROR:\x1b[0m ${msg}`);
  process.exitCode = 1;
}

function validateManifest(manifest, dirName) {
  const errors = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return ["manifest.json must be a JSON object"];
  }
  if (typeof manifest.id !== "string" || !VALID_ID_RE.test(manifest.id)) {
    errors.push(`invalid manifest.id: ${JSON.stringify(manifest.id)}`);
  } else if (manifest.id !== dirName) {
    errors.push(
      `directory name "${dirName}" must match manifest.id "${manifest.id}"`,
    );
  }
  if (typeof manifest.name !== "string" || !manifest.name.trim()) {
    errors.push("manifest.name is required");
  }
  if (typeof manifest.version !== "string" || !/^\d+\.\d+\.\d+/.test(manifest.version)) {
    errors.push(`manifest.version should be semver (got ${JSON.stringify(manifest.version)})`);
  }
  if (typeof manifest.description !== "string" || !manifest.description.trim()) {
    errors.push("manifest.description is required");
  }
  if (typeof manifest.author !== "string" || !manifest.author.trim()) {
    errors.push("manifest.author is required");
  }
  if (manifest.category && !VALID_CATEGORIES.has(manifest.category)) {
    errors.push(`unknown manifest.category: ${manifest.category}`);
  }
  if (!Array.isArray(manifest.permissions)) {
    errors.push("manifest.permissions must be an array");
  } else {
    for (const perm of manifest.permissions) {
      if (!VALID_PERMISSIONS.has(perm)) {
        errors.push(`unknown permission "${perm}"`);
      }
    }
  }
  return errors;
}

function checkStandaloneEntry(entryPath, code) {
  const errors = [];
  const bytes = Buffer.byteLength(code, "utf8");
  if (bytes === 0) errors.push("entry module is empty");
  if (bytes > MAX_ENTRY_BYTES) {
    errors.push(`entry module exceeds ${MAX_ENTRY_BYTES} bytes (${bytes})`);
  }

  // Ensure standalone plugins have zero static host/npm imports so they run cleanly in Blob ESM
  if (/^\s*import\s+[\s\S]*?\s+from\s+["'][^"']+["']/m.test(code)) {
    errors.push(
      "standalone plugin entry must not contain static `import ... from` statements; use the injected PluginContext SDK instead",
    );
  }

  // Validate syntax using Node's native parser
  try {
    execFileSync(process.execPath, ["--check", entryPath], {
      stdio: "pipe",
    });
  } catch (err) {
    const stderr = err?.stderr ? String(err.stderr).trim() : String(err);
    errors.push(`syntax check failed:\n${stderr}`);
  }
  return errors;
}

function main() {
  if (!fs.existsSync(PLUGINS_DIR)) {
    fail(`Plugins directory not found: ${PLUGINS_DIR}`);
    return;
  }

  const filterIds = new Set(process.argv.slice(2).filter(Boolean));
  const entries = fs
    .readdirSync(PLUGINS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => d.name)
    .sort();

  const targets =
    filterIds.size > 0 ? entries.filter((name) => filterIds.has(name)) : entries;

  if (targets.length === 0) {
    fail(
      filterIds.size > 0
        ? `No matching plugins found for: ${Array.from(filterIds).join(", ")}`
        : "No plugin directories found under plugins/",
    );
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const registryItems = [];
  const packedAt = new Date().toISOString();

  for (const dirName of targets) {
    const pluginDir = path.join(PLUGINS_DIR, dirName);
    const manifestPath = path.join(pluginDir, "manifest.json");
    if (!fs.existsSync(manifestPath)) {
      fail(`${dirName}: missing manifest.json`);
      continue;
    }

    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } catch (err) {
      fail(`${dirName}: failed to parse manifest.json (${err.message})`);
      continue;
    }

    const manifestErrors = validateManifest(manifest, dirName);
    if (manifestErrors.length > 0) {
      fail(`${dirName}: ${manifestErrors.join("; ")}`);
      continue;
    }

    const entryFile = manifest.entry || "index.mjs";
    const entryPath = path.join(pluginDir, entryFile);
    if (!fs.existsSync(entryPath)) {
      fail(`${dirName}: missing entry file "${entryFile}"`);
      continue;
    }

    const entryCode = fs.readFileSync(entryPath, "utf8");
    const entryErrors = checkStandaloneEntry(entryPath, entryCode);
    if (entryErrors.length > 0) {
      fail(`${dirName}: ${entryErrors.join("; ")}`);
      continue;
    }

    const bundle = {
      format: "mofli-plugin-v1",
      manifest,
      entryCode,
      packedAt,
    };

    const bundleFile = `${manifest.id}-${manifest.version}.mofli-plugin.json`;
    const bundlePath = path.join(OUT_DIR, bundleFile);
    const bundleText = `${JSON.stringify(bundle, null, 2)}\n`;
    fs.writeFileSync(bundlePath, bundleText, "utf8");

    const sha256 = crypto.createHash("sha256").update(bundleText).digest("hex");
    const sizeBytes = Buffer.byteLength(bundleText, "utf8");

    registryItems.push({
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      category: manifest.category || "other",
      tags: manifest.tags || [],
      description: manifest.description,
      author: manifest.author,
      icon: manifest.icon || "puzzle",
      minAppVersion: manifest.minAppVersion || "0.2.0",
      permissions: manifest.permissions,
      bundleFile,
      sizeBytes,
      sha256,
    });

    console.log(
      `  ✓ ${manifest.id}@${manifest.version}  [${manifest.category || "other"}]  -> dist-plugins/${bundleFile} (${(sizeBytes / 1024).toFixed(1)} KB)`,
    );
  }

  if (process.exitCode && process.exitCode !== 0) {
    return;
  }

  // Only rewrite full registry.json when packing all plugins
  if (filterIds.size === 0) {
    const registry = {
      format: "mofli-plugin-registry-v1",
      generatedAt: packedAt,
      count: registryItems.length,
      plugins: registryItems,
    };
    fs.writeFileSync(
      path.join(OUT_DIR, "registry.json"),
      `${JSON.stringify(registry, null, 2)}\n`,
      "utf8",
    );
    console.log(
      `\nPacked ${registryItems.length} standalone plugin(s) + dist-plugins/registry.json`,
    );
  } else {
    console.log(`\nPacked ${registryItems.length} targeted plugin(s)`);
  }
}

main();
