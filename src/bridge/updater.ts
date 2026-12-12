import {
  buildDeskpetUpdateCheckUrl,
  buildReleaseTagUrl,
  GITHUB_LATEST_RELEASE_API,
  GITHUB_RELEASES_URL,
  JSDELIVR_TAGS_API,
  OFFICIAL_DOWNLOAD_PAGE_URL,
  OFFICIAL_WEBSITE_HOST,
  OFFICIAL_WEBSITE_URL,
} from "../config/hosts.js";
import type { AppMetaInfo } from "../types.js";

export {
  buildReleaseTagUrl,
  GITHUB_LATEST_RELEASE_API,
  GITHUB_RELEASES_URL,
  JSDELIVR_TAGS_API,
  OFFICIAL_DOWNLOAD_PAGE_URL,
  OFFICIAL_WEBSITE_HOST,
  OFFICIAL_WEBSITE_URL,
};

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

export interface CloudUpdateAsset {
  platform: "macos" | "windows";
  arch: "aarch64" | "x64";
  format: "dmg" | "exe" | "msi";
  fileName: string;
  url: string;
  sizeBytes: number | null;
  sha256: string | null;
  mirrored: boolean;
}

export interface CloudUpdateResponse {
  product?: string;
  latest?: {
    version?: string;
    tag?: string;
    publishedAt?: string | null;
    notes?: string | null;
    releasePageUrl?: string;
    sourceUrl?: string;
  };
  assets?: CloudUpdateAsset[];
  checkedAt?: string;
  currentVersion?: string | null;
  updateAvailable?: boolean | null;
  recommended?: CloudUpdateAsset | null;
  warnings?: Array<{ code?: string; message?: string }>;
}

interface JsDelivrPackagePayload {
  versions?: Array<{ version?: string }>;
}

export interface ManualUpdateCandidate {
  version: string;
  publishedAt?: string;
  body?: string;
  /** Secondary GitHub release notes / backup page */
  releaseUrl: string;
  /** Primary China-accessible official download page */
  downloadUrl: string;
  /** Official website landing URL */
  websiteUrl: string;
  /** Direct verified installer URL (CDN mirror or cloud proxy) */
  installerUrl?: string;
  assetName?: string;
  assetSizeBytes?: number;
  assetSha256?: string;
  mirrored?: boolean;
  source: "superun-cloud" | "jsdelivr" | "github";
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, "");
}

export function formatAssetSize(bytes?: number | null): string | undefined {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) {
    return undefined;
  }
  const mib = 1024 * 1024;
  if (bytes >= mib) return `${(bytes / mib).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.round(bytes)} B`;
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
 * Pick the most suitable GitHub release installer asset for the current OS / CPU architecture.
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

function selectCloudAsset(
  assets: readonly CloudUpdateAsset[] | undefined,
  platform?: string,
  arch?: string,
): CloudUpdateAsset | null {
  if (!assets || assets.length === 0) return null;
  if (platform === "macos") {
    const normalizedArch =
      arch === "aarch64" || arch === "arm64"
        ? "aarch64"
        : arch === "x86_64" || arch === "x64" || arch === "amd64"
          ? "x64"
          : null;
    if (!normalizedArch) return null;
    return (
      assets.find(
        (asset) =>
          asset.platform === "macos" &&
          asset.arch === normalizedArch &&
          asset.format === "dmg",
      ) ?? null
    );
  }
  if (platform === "windows") {
    if (arch && arch !== "x64" && arch !== "x86_64" && arch !== "amd64") {
      return null;
    }
    return (
      assets.find(
        (asset) =>
          asset.platform === "windows" &&
          asset.arch === "x64" &&
          asset.format === "exe",
      ) ??
      assets.find(
        (asset) =>
          asset.platform === "windows" &&
          asset.arch === "x64" &&
          asset.format === "msi",
      ) ??
      null
    );
  }
  return null;
}

/** Clean release notes markdown into a compact readable summary for the Workshop card. */
export function summarizeReleaseNotes(raw?: string | null): string | undefined {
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

function defaultBrowserFetchJson(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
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
 * Parse the official Superun Cloud `/apps/mofli-deskpet/latest` response contract.
 */
export function resolveCloudUpdate(
  payload: CloudUpdateResponse,
  meta: AppMetaInfo,
): ManualUpdateCandidate | null {
  const latestVersion = normalizeVersion(
    payload.latest?.version || payload.latest?.tag || "",
  );
  if (!latestVersion) return null;

  const isNewer =
    typeof payload.updateAvailable === "boolean"
      ? payload.updateAvailable && compareSemver(latestVersion, meta.version) > 0
      : compareSemver(latestVersion, meta.version) > 0;
  if (!isNewer) return null;

  const matchedAsset =
    payload.recommended ??
    selectCloudAsset(payload.assets, meta.platform, meta.arch);

  return {
    version: latestVersion,
    publishedAt: payload.latest?.publishedAt ?? undefined,
    body: summarizeReleaseNotes(payload.latest?.notes),
    releaseUrl:
      payload.latest?.releasePageUrl || buildReleaseTagUrl(latestVersion),
    downloadUrl: OFFICIAL_DOWNLOAD_PAGE_URL,
    websiteUrl: OFFICIAL_WEBSITE_URL,
    installerUrl: matchedAsset?.url,
    assetName: matchedAsset?.fileName,
    assetSizeBytes:
      typeof matchedAsset?.sizeBytes === "number"
        ? matchedAsset.sizeBytes
        : undefined,
    assetSha256: matchedAsset?.sha256 ?? undefined,
    mirrored: matchedAsset?.mirrored,
    source: "superun-cloud",
  };
}

/**
 * Parse jsDelivr's GitHub tags response (China-friendly CDN fallback).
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
    websiteUrl: OFFICIAL_WEBSITE_URL,
    source: "jsdelivr",
  };
}

/**
 * Evaluate a GitHub latest-release payload against the currently installed version.
 * Always prioritizes the official website download section for domestic users.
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
    websiteUrl: OFFICIAL_WEBSITE_URL,
    assetName: matchedAsset?.name,
    source: "github",
  };
}

/**
 * China-first multi-source update check:
 * 1. Official Superun Cloud API (`config/hosts.json` -> `apps/mofli-deskpet/latest`)
 *    Returns version comparison, release notes, CDN-mirrored direct installer URL, size & SHA-256.
 * 2. Fallback: jsDelivr GitHub tags API
 * 3. Fallback: GitHub Releases API
 */
export async function fetchLatestUpdateChinaFirst(
  meta: AppMetaInfo,
  fetcher: UpdateJsonFetcher = defaultBrowserFetchJson,
): Promise<ManualUpdateCandidate | null> {
  const errors: string[] = [];

  // 1. Official Superun Cloud API (returns mirrored CDN installer + SHA-256)
  try {
    const cloudUrl = buildDeskpetUpdateCheckUrl({
      version: meta.version,
      platform: meta.platform && meta.platform !== "web" ? meta.platform : undefined,
      arch: meta.arch && meta.arch !== "web" ? meta.arch : undefined,
    });
    const raw = await fetcher(cloudUrl);
    const parsed = JSON.parse(raw) as CloudUpdateResponse;
    if (parsed && (parsed.latest?.version || parsed.latest?.tag)) {
      return resolveCloudUpdate(parsed, meta);
    }
    errors.push("云端版本响应缺少版本号");
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  // 2. China-friendly CDN fallback: jsDelivr GitHub tags
  try {
    const raw = await fetcher(JSDELIVR_TAGS_API);
    const parsed = JSON.parse(raw) as JsDelivrPackagePayload;
    if (Array.isArray(parsed?.versions) && parsed.versions.length > 0) {
      return resolveJsDelivrUpdate(parsed, meta);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  // 3. International fallback: GitHub Releases API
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
