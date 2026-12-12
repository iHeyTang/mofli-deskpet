import rawHosts from "../../config/hosts.json";

export interface ExternalHostsConfig {
  website: {
    origin: string;
    downloadPath: string;
    studioPath?: string;
    communityPath?: string;
    vaultPath?: string;
    studioAllowedOriginSuffixes?: readonly string[];
  };
  cloud: {
    origin: string;
    functionsPrefix: string;
    functionEnvPrefix: string;
    appsFunction: string;
    studioCreationsFunction?: string;
    productSlug: string;
  };
  cdn: {
    downloadHosts: readonly string[];
  };
  fallback: {
    githubRepo: string;
    githubApiOrigin: string;
    githubWebOrigin: string;
    jsdelivrOrigin: string;
  };
}

function stripTrailingSlash(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function ensureLeadingSlash(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

function readEnv(key: string): string | undefined {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const val = env?.[key];
  return typeof val === "string" ? val : undefined;
}

function extractHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  }
}

const base = rawHosts as ExternalHostsConfig;

const websiteOrigin = stripTrailingSlash(
  readEnv("VITE_MOFLI_WEBSITE_ORIGIN")?.trim() || base.website.origin,
);
const websiteDownloadPath = ensureLeadingSlash(base.website.downloadPath || "/#download");
const websiteStudioPath = ensureLeadingSlash(base.website.studioPath || "/studio");
const websiteCommunityPath = ensureLeadingSlash(base.website.communityPath || "/community");
const websiteVaultPath = ensureLeadingSlash(base.website.vaultPath || "/vault");

const cloudOrigin = stripTrailingSlash(
  readEnv("VITE_MOFLI_CLOUD_ORIGIN")?.trim() || base.cloud.origin,
);
const cloudFunctionsPrefix = stripTrailingSlash(
  ensureLeadingSlash(base.cloud.functionsPrefix || "/functions/v1"),
);
const envPrefixOverride = readEnv("VITE_MOFLI_CLOUD_ENV_PREFIX");
const cloudFunctionEnvPrefix =
  envPrefixOverride !== undefined ? envPrefixOverride.trim() : base.cloud.functionEnvPrefix;

const githubApiOrigin = stripTrailingSlash(base.fallback.githubApiOrigin);
const githubWebOrigin = stripTrailingSlash(base.fallback.githubWebOrigin);
const jsdelivrOrigin = stripTrailingSlash(base.fallback.jsdelivrOrigin);
const githubRepo = base.fallback.githubRepo.trim().replace(/^\/+|\/+$/g, "");

/**
 * Single source of truth for all external hosts/URLs used by Mofli Deskpet.
 * Edit `/config/hosts.json` to switch domains (e.g. migrating off `*.db.superun.com`
 * or changing the official website / CDN domain) — both frontend and Rust read it.
 */
export const SERVICE_HOSTS = Object.freeze({
  websiteOrigin,
  websiteHost: extractHost(websiteOrigin),
  websiteDownloadUrl: `${websiteOrigin}${websiteDownloadPath}`,
  websiteStudioUrl: `${websiteOrigin}${websiteStudioPath}`,
  websiteCommunityUrl: `${websiteOrigin}${websiteCommunityPath}`,
  websiteVaultUrl: `${websiteOrigin}${websiteVaultPath}`,
  cloudOrigin,
  cloudHost: extractHost(cloudOrigin),
  cloudFunctionsPrefix,
  cloudFunctionEnvPrefix,
  appsFunction: base.cloud.appsFunction.trim(),
  studioCreationsFunction: (base.cloud.studioCreationsFunction || "studio-creations").trim(),
  productSlug: base.cloud.productSlug.trim(),
  allowedDownloadHosts: Object.freeze(
    Array.from(
      new Set([
        ...base.cdn.downloadHosts.map((h) => h.trim().toLowerCase()).filter(Boolean),
        extractHost(cloudOrigin).toLowerCase(),
        extractHost(websiteOrigin).toLowerCase(),
      ]),
    ),
  ),
  githubRepo,
  githubApiOrigin,
  githubWebOrigin,
  jsdelivrOrigin,
});

/** Build a Superun Cloud Edge Function URL (reusable by updater, community, cloud sync, etc.). */
export function buildCloudFunctionUrl(functionName: string, subPath = ""): string {
  const slug = `${SERVICE_HOSTS.cloudFunctionEnvPrefix}${functionName.trim().replace(/^\/+/, "")}`;
  const tail = subPath ? ensureLeadingSlash(subPath) : "";
  return `${SERVICE_HOSTS.cloudOrigin}${SERVICE_HOSTS.cloudFunctionsPrefix}/${slug}${tail}`;
}

export const OFFICIAL_WEBSITE_URL = SERVICE_HOSTS.websiteOrigin;
export const OFFICIAL_WEBSITE_HOST = SERVICE_HOSTS.websiteHost;
export const OFFICIAL_DOWNLOAD_PAGE_URL = SERVICE_HOSTS.websiteDownloadUrl;
export const OFFICIAL_STUDIO_URL = SERVICE_HOSTS.websiteStudioUrl;
export const OFFICIAL_COMMUNITY_URL = SERVICE_HOSTS.websiteCommunityUrl;
export const OFFICIAL_VAULT_URL = SERVICE_HOSTS.websiteVaultUrl;

export const CLOUD_UPDATE_API_URL = buildCloudFunctionUrl(
  SERVICE_HOSTS.appsFunction,
  `/${SERVICE_HOSTS.productSlug}/latest`,
);
export const CLOUD_STUDIO_CREATIONS_URL = buildCloudFunctionUrl(
  SERVICE_HOSTS.studioCreationsFunction,
);

export const JSDELIVR_TAGS_API = `${SERVICE_HOSTS.jsdelivrOrigin}/v1/packages/gh/${SERVICE_HOSTS.githubRepo}`;
export const GITHUB_LATEST_RELEASE_API = `${SERVICE_HOSTS.githubApiOrigin}/repos/${SERVICE_HOSTS.githubRepo}/releases/latest`;
export const GITHUB_RELEASES_URL = `${SERVICE_HOSTS.githubWebOrigin}/${SERVICE_HOSTS.githubRepo}/releases/latest`;

export function buildDeskpetUpdateCheckUrl(params: {
  version?: string;
  platform?: string;
  arch?: string;
  format?: string;
}): string {
  const url = new URL(CLOUD_UPDATE_API_URL);
  if (params.version?.trim()) url.searchParams.set("version", params.version.trim());
  if (params.platform?.trim()) url.searchParams.set("platform", params.platform.trim());
  if (params.arch?.trim()) url.searchParams.set("arch", params.arch.trim());
  if (params.format?.trim()) url.searchParams.set("format", params.format.trim());
  return url.toString();
}

export function buildReleaseTagUrl(version: string): string {
  const clean = version.trim().replace(/^[vV]/, "");
  return clean
    ? `${SERVICE_HOSTS.githubWebOrigin}/${SERVICE_HOSTS.githubRepo}/releases/tag/v${clean}`
    : GITHUB_RELEASES_URL;
}
