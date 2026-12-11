import type { AppMetaInfo } from "../types.js";

export const OFFICIAL_WEBSITE_URL = "https://mofli.superun.yun";
export const OFFICIAL_DOWNLOAD_PAGE_URL = "https://mofli.superun.yun/#ecosystem";
export const SUPERUN_LATEST_JSON_URL = "https://mofli.superun.yun/latest.json";
export const JSDELIVR_TAGS_API =
  "https://data.jsdelivr.com/v1/packages/gh/iHeyTang/mofli-deskpet";
export const GITHUB_LATEST_RELEASE_API =
  "https://api.github.com/repos/iHeyTang/mofli-deskpet/releases/latest";
export const GITHUB_RELEASES_URL =
  "https://github.com/iHeyTang/mofli-deskpet/releases/latest";

const IGNORED_UPDATE_KEY = "mofli.deskpet.ignored_update.v1";

export type UpdateJsonFetcher = (url: string) => Promise<string>;

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
}

export interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface SuperunManifestPayload {
  version?: string;
  tag_name?: string;
  notes?: string;
  body?: string;
  url?: string;
  downloadUrl?: string;
  download_url?: string;
  releaseUrl?: string;
  release_url?: string;
  platforms?: Record<string, { url?: string; signature?: string }>;
  assets?: GitHubReleaseAsset[];
}

interface JsDelivrPackagePayload {
  versions?: Array<{ version?: string }>;
}

export interface ManualUpdateCandidate {
  version: string;
  body?: string;
  /** Secondary GitHub release notes / backup page */
  releaseUrl: string;
  /** Primary China-accessible download page (defaults to mofli.superun.yun/#ecosystem) */
  downloadUrl: string;
  /** Official website landing URL */
  websiteUrl: string;
  assetName?: string;
  source: "superun" | "jsdelivr" | "github";
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, "");
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = normalizeVersion(raw).split("+")[0] ?? "";
  const [corePart, prePart] = cleaned.split("-", 2);
  if (!corePart) return null;
  const nums = corePart.split(".").map((n) => Number.parseInt(n, 10));
  if (nums.length === 0 || nums.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  return {
    major: nums[0] ?? 0,
    minor: nums[1] ?? 0,
    patch: nums[2] ?? 0,
    prerelease: prePart ? prePart.split(".") : [],
  };
}

/**
 * Compare two SemVer strings (`remote` vs `current`).
 * Returns `1` when remote > current, `-1` when remote < current, `0` when equal.
 */
export function compareSemver(remote: string, current: string): number {
  const a = parseSemver(remote);
  const b = parseSemver(current);
  if (!a || !b) {
    const na = normalizeVersion(remote);
    const nb = normalizeVersion(current);
    return na === nb ? 0 : na > nb ? 1 : -1;
  }
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;

  // Stable release > prerelease of same core version
  if (a.prerelease.length === 0 && b.prerelease.length > 0) return 1;
  if (a.prerelease.length > 0 && b.prerelease.length === 0) return -1;

  const len = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < len; i++) {
    const pa = a.prerelease[i];
    const pb = b.prerelease[i];
    if (pa === undefined) return -1;
    if (pb === undefined) return 1;
    const na = /^\d+$/.test(pa) ? Number(pa) : null;
    const nb = /^\d+$/.test(pb) ? Number(pb) : null;
    if (na !== null && nb !== null) {
      if (na !== nb) return na > nb ? 1 : -1;
    } else if (na !== null) {
      return -1;
    } else if (nb !== null) {
      return 1;
    } else if (pa !== pb) {
      return pa > pb ? 1 : -1;
    }
  }
  return 0;
}

/**
 * Pick the most suitable release installer asset for the current OS / CPU architecture.
 */
export function selectPlatformAsset(
  assets: readonly GitHubReleaseAsset[] | undefined,
  platform?: string,
  arch?: string,
): GitHubReleaseAsset | null {
  if (!assets || assets.length === 0) return null;
  const lower = assets.map((asset) => ({
    asset,
    name: asset.name.toLowerCase(),
  }));

  if (platform === "macos") {
    const isArm = arch === "aarch64" || arch === "arm64";
    const archTag = isArm ? "aarch64" : "x64";
    return (
      lower.find(
        (x) => x.name.endsWith(".dmg") && x.name.includes(archTag),
      )?.asset ??
      lower.find((x) => x.name.endsWith(".dmg"))?.asset ??
      null
    );
  }

  if (platform === "windows") {
    return (
      lower.find((x) => x.name.endsWith("-setup.exe"))?.asset ??
      lower.find((x) => x.name.endsWith(".exe"))?.asset ??
      lower.find((x) => x.name.endsWith(".msi"))?.asset ??
      null
    );
  }

  return null;
}

function platformTargetKey(platform?: string, arch?: string): string | null {
  if (platform === "macos") {
    return arch === "aarch64" || arch === "arm64"
      ? "darwin-aarch64"
      : "darwin-x86_64";
  }
  if (platform === "windows") return "windows-x86_64";
  return null;
}

/** Clean release notes markdown into a compact readable summary for the Workshop card. */
export function summarizeReleaseNotes(raw?: string): string | undefined {
  if (!raw) return undefined;
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 0 &&
        !line.startsWith("#") &&
        !line.startsWith("```") &&
        !line.startsWith(">"),
    )
    .map((line) =>
      line
        .replace(/^[-*•]\s+/, "• ")
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/`([^`]+)`/g, "$1"),
    );
  if (lines.length === 0) return undefined;
  return lines.slice(0, 3).join("\n");
}

export function buildReleaseTagUrl(version: string): string {
  const clean = normalizeVersion(version);
  return clean
    ? `https://github.com/iHeyTang/mofli-deskpet/releases/tag/v${clean}`
    : GITHUB_RELEASES_URL;
}

function defaultBrowserFetchJson(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  return fetch(url, {
    headers: { Accept: "application/json, application/vnd.github+json" },
    signal: controller.signal,
  })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ct = (res.headers.get("content-type") ?? "").toLowerCase();
      const text = await res.text();
      if (ct.includes("text/html") || text.trimStart().startsWith("<")) {
        throw new Error("非 JSON 响应");
      }
      return text;
    })
    .finally(() => window.clearTimeout(timer));
}

/**
 * Parse a `mofli.superun.yun/latest.json` or `/version.json` payload
 * (supports both standard Tauri v2 `latest.json` and simplified `{ version, notes, url }`).
 */
export function resolveSuperunManifestUpdate(
  manifest: SuperunManifestPayload,
  meta: AppMetaInfo,
): ManualUpdateCandidate | null {
  const latestVersion = normalizeVersion(
    manifest.version || manifest.tag_name || "",
  );
  if (!latestVersion) return null;
  if (compareSemver(latestVersion, meta.version) <= 0) return null;

  const targetKey = platformTargetKey(meta.platform, meta.arch);
  const platformEntry = targetKey ? manifest.platforms?.[targetKey] : undefined;
  const matchedAsset = selectPlatformAsset(
    manifest.assets,
    meta.platform,
    meta.arch,
  );
  const downloadUrl =
    manifest.downloadUrl ||
    manifest.download_url ||
    manifest.url ||
    OFFICIAL_DOWNLOAD_PAGE_URL;
  const releaseUrl =
    manifest.releaseUrl ||
    manifest.release_url ||
    buildReleaseTagUrl(latestVersion);
  const inferredAsset =
    matchedAsset?.name ??
    (platformEntry?.url
      ? platformEntry.url.split("/").pop()?.split("?")[0]
      : undefined);

  return {
    version: latestVersion,
    body: summarizeReleaseNotes(manifest.notes || manifest.body),
    releaseUrl,
    downloadUrl,
    websiteUrl: OFFICIAL_DOWNLOAD_PAGE_URL,
    assetName: inferredAsset,
    source: "superun",
  };
}

/**
 * Parse jsDelivr's GitHub tags response (China-friendly CDN, auto-updates with git tags).
 */
export function resolveJsDelivrUpdate(
  payload: JsDelivrPackagePayload,
  meta: AppMetaInfo,
): ManualUpdateCandidate | null {
  const versions = (payload.versions ?? [])
    .map((v) => normalizeVersion(v.version ?? ""))
    .filter((v) => /^\d+\.\d+\.\d+$/.test(v));
  if (versions.length === 0) return null;

  let latest = versions[0]!;
  for (let i = 1; i < versions.length; i++) {
    if (compareSemver(versions[i]!, latest) > 0) {
      latest = versions[i]!;
    }
  }
  if (compareSemver(latest, meta.version) <= 0) return null;

  return {
    version: latest,
    releaseUrl: buildReleaseTagUrl(latest),
    downloadUrl: OFFICIAL_DOWNLOAD_PAGE_URL,
    websiteUrl: OFFICIAL_DOWNLOAD_PAGE_URL,
    source: "jsdelivr",
  };
}

/**
 * Evaluate a GitHub latest-release payload against the currently installed version.
 * Always prioritizes `mofli.superun.yun/#ecosystem` as primary download page for domestic users.
 */
export function resolveManualReleaseUpdate(
  release: GitHubReleasePayload,
  meta: AppMetaInfo,
): ManualUpdateCandidate | null {
  if (release.draft || release.prerelease) return null;
  const tag = release.tag_name || release.name || "";
  const latestVersion = normalizeVersion(tag);
  if (!latestVersion) return null;
  if (compareSemver(latestVersion, meta.version) <= 0) return null;

  const releaseUrl = release.html_url || buildReleaseTagUrl(latestVersion);
  const matchedAsset = selectPlatformAsset(
    release.assets,
    meta.platform,
    meta.arch,
  );

  return {
    version: latestVersion,
    body: summarizeReleaseNotes(release.body),
    releaseUrl,
    downloadUrl: OFFICIAL_DOWNLOAD_PAGE_URL,
    websiteUrl: OFFICIAL_DOWNLOAD_PAGE_URL,
    assetName: matchedAsset?.name,
    source: "github",
  };
}

/**
 * China-first multi-source update check:
 * 1. `https://mofli.superun.yun/latest.json` (primary domestic manifest, Tauri-compatible)
 * 2. `https://data.jsdelivr.com/v1/packages/gh/iHeyTang/mofli-deskpet` (China-friendly CDN tags)
 * 3. `https://api.github.com/repos/iHeyTang/mofli-deskpet/releases/latest` (international fallback)
 */
export async function fetchLatestUpdateChinaFirst(
  meta: AppMetaInfo,
  fetcher: UpdateJsonFetcher = defaultBrowserFetchJson,
): Promise<ManualUpdateCandidate | null> {
  const errors: string[] = [];

  // 1. Domestic primary: mofli.superun.yun/latest.json
  try {
    const raw = await fetcher(SUPERUN_LATEST_JSON_URL);
    const parsed = JSON.parse(raw) as SuperunManifestPayload;
    if (parsed && (parsed.version || parsed.tag_name)) {
      return resolveSuperunManifestUpdate(parsed, meta);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  // 3. China-friendly CDN fallback: jsDelivr GitHub tags (fast in mainland China, zero manual JSON needed)
  try {
    const raw = await fetcher(JSDELIVR_TAGS_API);
    const parsed = JSON.parse(raw) as JsDelivrPackagePayload;
    if (Array.isArray(parsed?.versions) && parsed.versions.length > 0) {
      return resolveJsDelivrUpdate(parsed, meta);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  // 4. International fallback: GitHub Releases API
  try {
    const raw = await fetcher(GITHUB_LATEST_RELEASE_API);
    const parsed = JSON.parse(raw) as GitHubReleasePayload;
    if (parsed && (parsed.tag_name || parsed.name)) {
      return resolveManualReleaseUpdate(parsed, meta);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  throw new Error(
    errors.length > 0
      ? "更新检测连接超时或暂不可用"
      : "未获取到有效版本信息",
  );
}

export function loadIgnoredUpdateVersion(): string | null {
  try {
    const val = localStorage.getItem(IGNORED_UPDATE_KEY);
    return val ? normalizeVersion(val) : null;
  } catch {
    return null;
  }
}

export function saveIgnoredUpdateVersion(version: string | null): void {
  try {
    if (!version) localStorage.removeItem(IGNORED_UPDATE_KEY);
    else localStorage.setItem(IGNORED_UPDATE_KEY, normalizeVersion(version));
  } catch {
    // Ignore storage errors in restricted webviews
  }
}
