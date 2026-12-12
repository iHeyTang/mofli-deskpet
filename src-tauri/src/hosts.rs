use serde::Deserialize;
use std::sync::OnceLock;
use url::Url;

const RAW_HOSTS_JSON: &str = include_str!("../../config/hosts.json");

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebsiteHosts {
    pub origin: String,
    #[allow(dead_code)]
    pub download_path: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub studio_path: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub community_path: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub vault_path: String,
    #[serde(default)]
    pub studio_allowed_origin_suffixes: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudHosts {
    pub origin: String,
    pub functions_prefix: String,
    pub function_env_prefix: String,
    pub apps_function: String,
    #[serde(default = "default_studio_creations_fn")]
    pub studio_creations_function: String,
    pub product_slug: String,
}

fn default_studio_creations_fn() -> String {
    "studio-creations".to_string()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CdnHosts {
    pub download_hosts: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FallbackHosts {
    pub github_repo: String,
    pub github_api_origin: String,
    pub github_web_origin: String,
    pub jsdelivr_origin: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalHostsConfig {
    pub website: WebsiteHosts,
    pub cloud: CloudHosts,
    pub cdn: CdnHosts,
    pub fallback: FallbackHosts,
}

static HOSTS: OnceLock<ExternalHostsConfig> = OnceLock::new();

fn trim_trailing_slash(s: &str) -> String {
    s.trim().trim_end_matches('/').to_string()
}

fn ensure_leading_slash(s: &str) -> String {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        String::new()
    } else if trimmed.starts_with('/') {
        trimmed.to_string()
    } else {
        format!("/{trimmed}")
    }
}

pub fn config() -> &'static ExternalHostsConfig {
    HOSTS.get_or_init(|| {
        let mut cfg: ExternalHostsConfig = serde_json::from_str(RAW_HOSTS_JSON)
            .expect("config/hosts.json must be valid ExternalHostsConfig JSON");

        if let Some(origin) = option_env!("MOFLI_WEBSITE_ORIGIN")
            .or(option_env!("VITE_MOFLI_WEBSITE_ORIGIN"))
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            cfg.website.origin = origin.to_string();
        }
        if let Some(origin) = option_env!("MOFLI_CLOUD_ORIGIN")
            .or(option_env!("VITE_MOFLI_CLOUD_ORIGIN"))
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            cfg.cloud.origin = origin.to_string();
        }
        if let Some(prefix) =
            option_env!("MOFLI_CLOUD_ENV_PREFIX").or(option_env!("VITE_MOFLI_CLOUD_ENV_PREFIX"))
        {
            cfg.cloud.function_env_prefix = prefix.trim().to_string();
        }

        cfg.website.origin = trim_trailing_slash(&cfg.website.origin);
        cfg.cloud.origin = trim_trailing_slash(&cfg.cloud.origin);
        cfg.cloud.functions_prefix =
            trim_trailing_slash(&ensure_leading_slash(&cfg.cloud.functions_prefix));
        cfg.fallback.github_api_origin = trim_trailing_slash(&cfg.fallback.github_api_origin);
        cfg.fallback.github_web_origin = trim_trailing_slash(&cfg.fallback.github_web_origin);
        cfg.fallback.jsdelivr_origin = trim_trailing_slash(&cfg.fallback.jsdelivr_origin);
        cfg.fallback.github_repo = cfg.fallback.github_repo.trim().trim_matches('/').to_string();
        cfg
    })
}

fn origin_matches(candidate: &Url, configured_origin: &str) -> bool {
    let Ok(base) = Url::parse(configured_origin) else {
        return false;
    };
    candidate.scheme() == "https"
        && base.scheme() == "https"
        && candidate.host_str().map(str::to_ascii_lowercase)
            == base.host_str().map(str::to_ascii_lowercase)
        && candidate.port_or_known_default() == base.port_or_known_default()
}

/// Validates whether `raw_url` is an allowed update-check JSON endpoint
/// according to the single central `config/hosts.json`.
pub fn is_allowed_update_url(raw_url: &str) -> bool {
    let Ok(url) = Url::parse(raw_url.trim()) else {
        return false;
    };
    if url.scheme() != "https" {
        return false;
    }

    let cfg = config();
    let path = url.path().trim_end_matches('/');

    // 1. Primary Superun Cloud update endpoint (supports both configured env prefix and unprefixed preview slug on the exact cloud origin)
    if origin_matches(&url, &cfg.cloud.origin) {
        let env_path = format!(
            "{}/{}{}/{}/latest",
            cfg.cloud.functions_prefix,
            cfg.cloud.function_env_prefix,
            cfg.cloud.apps_function,
            cfg.cloud.product_slug
        );
        let base_path = format!(
            "{}/{}/{}/latest",
            cfg.cloud.functions_prefix, cfg.cloud.apps_function, cfg.cloud.product_slug
        );
        if path == env_path || path == base_path {
            return true;
        }
    }

    // 2. Fallback: jsDelivr GitHub tags API
    if origin_matches(&url, &cfg.fallback.jsdelivr_origin) {
        let expected = format!("/v1/packages/gh/{}", cfg.fallback.github_repo);
        if path == expected {
            return true;
        }
    }

    // 3. Fallback: GitHub Releases API
    if origin_matches(&url, &cfg.fallback.github_api_origin) {
        let expected_prefix = format!("/repos/{}/releases", cfg.fallback.github_repo);
        if path == expected_prefix || path.starts_with(&format!("{expected_prefix}/")) {
            return true;
        }
    }

    false
}

/// Validates whether `raw_url` is an allowed installer download URL
/// (official CDN hosts, configured cloud functions proxy, or official website origin).
pub fn is_allowed_download_url(raw_url: &str) -> bool {
    let Ok(url) = Url::parse(raw_url.trim()) else {
        return false;
    };
    if url.scheme() != "https" {
        return false;
    }
    let Some(host) = url.host_str().map(str::to_ascii_lowercase) else {
        return false;
    };

    let cfg = config();

    if cfg
        .cdn
        .download_hosts
        .iter()
        .any(|allowed| allowed.trim().eq_ignore_ascii_case(&host))
    {
        return true;
    }

    if origin_matches(&url, &cfg.cloud.origin) {
        let prefix = format!("{}/", cfg.cloud.functions_prefix);
        return url.path().starts_with(&prefix);
    }

    if origin_matches(&url, &cfg.website.origin) {
        return true;
    }

    false
}

/// Validates whether a browser `Origin` header is trusted to invoke `/api/studio/import`
/// on the local Deskpet loopback bridge.
pub fn is_allowed_studio_origin(raw_origin: &str) -> bool {
    let Ok(url) = Url::parse(raw_origin.trim()) else {
        return false;
    };
    let Some(host) = url.host_str().map(str::to_ascii_lowercase) else {
        return false;
    };

    // Allow local dev previews on loopback
    if (url.scheme() == "http" || url.scheme() == "https")
        && (host == "localhost" || host == "127.0.0.1")
    {
        return true;
    }

    if url.scheme() != "https" {
        return false;
    }

    let cfg = config();
    if origin_matches(&url, &cfg.website.origin) {
        return true;
    }

    for suffix in &cfg.website.studio_allowed_origin_suffixes {
        let s = suffix.trim().to_ascii_lowercase();
        if s.starts_with('.') && host.ends_with(&s) && host.len() > s.len() {
            return true;
        }
    }

    false
}

/// Builds the cloud endpoint URLs to fetch a saved studio creation by ID
/// (primary configured env prefix first, plus unprefixed preview fallback on the same cloud origin).
pub fn studio_creation_urls(creation_id: &str) -> Vec<String> {
    let cfg = config();
    let clean_id = creation_id.trim();
    let primary = format!(
        "{}{}/{}{}/{}",
        cfg.cloud.origin,
        cfg.cloud.functions_prefix,
        cfg.cloud.function_env_prefix,
        cfg.cloud.studio_creations_function,
        clean_id
    );
    let preview = format!(
        "{}{}/{}/{}",
        cfg.cloud.origin, cfg.cloud.functions_prefix, cfg.cloud.studio_creations_function, clean_id
    );
    if primary == preview {
        vec![primary]
    } else {
        vec![primary, preview]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_configured_cloud_and_fallback_update_urls() {
        let cfg = config();
        let prod_url = format!(
            "{}{}/{}{}/{}/latest?version=0.2.0&platform=macos&arch=aarch64",
            cfg.cloud.origin,
            cfg.cloud.functions_prefix,
            cfg.cloud.function_env_prefix,
            cfg.cloud.apps_function,
            cfg.cloud.product_slug
        );
        let preview_url = format!(
            "{}{}/{}/{}/latest",
            cfg.cloud.origin,
            cfg.cloud.functions_prefix,
            cfg.cloud.apps_function,
            cfg.cloud.product_slug
        );
        let jsdelivr_url = format!(
            "{}/v1/packages/gh/{}",
            cfg.fallback.jsdelivr_origin, cfg.fallback.github_repo
        );
        let github_url = format!(
            "{}/repos/{}/releases/latest",
            cfg.fallback.github_api_origin, cfg.fallback.github_repo
        );

        assert!(is_allowed_update_url(&prod_url));
        assert!(is_allowed_update_url(&preview_url));
        assert!(is_allowed_update_url(&jsdelivr_url));
        assert!(is_allowed_update_url(&github_url));
    }

    #[test]
    fn rejects_untrusted_or_insecure_update_urls() {
        let cfg = config();
        let insecure_cloud = format!(
            "http://{}{}/{}{}/{}/latest",
            Url::parse(&cfg.cloud.origin).unwrap().host_str().unwrap(),
            cfg.cloud.functions_prefix,
            cfg.cloud.function_env_prefix,
            cfg.cloud.apps_function,
            cfg.cloud.product_slug
        );
        let wrong_cloud_path = format!("{}{}/other/path", cfg.cloud.origin, cfg.cloud.functions_prefix);
        let legacy_site_json = format!("{}/latest.json", cfg.website.origin);

        assert!(!is_allowed_update_url(&insecure_cloud));
        assert!(!is_allowed_update_url(
            "https://api.github.com.evil.example/repos/iHeyTang/mofli-deskpet/releases/latest"
        ));
        assert!(!is_allowed_update_url(&wrong_cloud_path));
        assert!(!is_allowed_update_url(&legacy_site_json));
    }

    #[test]
    fn allows_only_trusted_installer_download_hosts() {
        let cfg = config();
        let cdn_host = &cfg.cdn.download_hosts[0];
        let cdn_url = format!("https://{cdn_host}/pkg/deskpet/Mofli.Deskpet_0.2.0_aarch64.dmg");
        let insecure_cdn = format!("http://{cdn_host}/pkg/Mofli.Deskpet_0.2.0_aarch64.dmg");
        let cloud_proxy = format!(
            "{}{}/{}deskpet?asset=macos-arm",
            cfg.cloud.origin, cfg.cloud.functions_prefix, cfg.cloud.function_env_prefix
        );
        let cloud_rest = format!("{}/rest/v1/secrets", cfg.cloud.origin);

        assert!(is_allowed_download_url(&cdn_url));
        assert!(is_allowed_download_url(&cloud_proxy));
        assert!(!is_allowed_download_url(&cloud_rest));
        assert!(!is_allowed_download_url(
            "https://evil.example.com/Mofli.Deskpet_0.2.0_aarch64.dmg"
        ));
        assert!(!is_allowed_download_url(&insecure_cdn));
    }

    #[test]
    fn validates_studio_import_origins() {
        let cfg = config();
        assert!(is_allowed_studio_origin(&cfg.website.origin));
        assert!(is_allowed_studio_origin("https://preview-abc.superun.yun"));
        assert!(is_allowed_studio_origin("http://localhost:5173"));
        assert!(is_allowed_studio_origin("http://127.0.0.1:14520"));
        assert!(!is_allowed_studio_origin("https://evil.example.com"));
        assert!(!is_allowed_studio_origin("http://mofli.superun.yun"));
    }
}
