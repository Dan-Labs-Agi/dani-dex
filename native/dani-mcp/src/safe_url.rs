use std::net::IpAddr;

use reqwest::Url;

/// Outbound platform URL guard: https (non-private literal), or http loopback only.
pub fn validate_platform_url(raw: &str, name: &str) -> Result<String, String> {
    let u = Url::parse(raw).map_err(|e| format!("{name}: invalid url ({e})"))?;
    if !u.username().is_empty() || u.password().is_some() {
        return Err(format!("{name}: must not embed credentials"));
    }
    let host = u
        .host_str()
        .ok_or_else(|| format!("{name}: missing host"))?
        .to_ascii_lowercase();
    if is_blocked_metadata_host(&host) {
        return Err(format!("{name}: blocked host"));
    }
    match u.scheme() {
        "https" => {
            if let Ok(ip) = host.parse::<IpAddr>() {
                if !ip.is_loopback() && is_private_or_link_local(ip) {
                    return Err(format!("{name}: private/link-local IP blocked"));
                }
            }
            Ok(raw.trim_end_matches('/').to_string())
        }
        "http" => {
            if !is_loopback_host(&host) {
                return Err(format!("{name}: http only allowed for loopback (got {host})"));
            }
            Ok(raw.trim_end_matches('/').to_string())
        }
        other => Err(format!("{name}: unsupported scheme {other}")),
    }
}

fn is_loopback_host(host: &str) -> bool {
    host == "localhost"
        || host == "127.0.0.1"
        || host == "::1"
        || host.parse::<IpAddr>().map(|ip| ip.is_loopback()).unwrap_or(false)
}

fn is_blocked_metadata_host(host: &str) -> bool {
    host == "metadata"
        || host == "metadata.google.internal"
        || host == "metadata.azure.com"
        || host.starts_with("169.254.")
}

fn is_private_or_link_local(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_private() || v4.is_link_local() || v4.is_unspecified(),
        IpAddr::V6(v6) => {
            // Unique local (fc/fd) + link-local fe80::/10 — std has limited helpers.
            let octets = v6.octets();
            (octets[0] & 0xfe) == 0xfc || (octets[0] == 0xfe && (octets[1] & 0xc0) == 0x80)
        }
    }
}

/// Strip `Bearer ` prefix case-insensitively.
pub fn bearer_token(header: &str) -> Option<&str> {
    let h = header.trim();
    if h.len() < 7 {
        return None;
    }
    if !h[..6].eq_ignore_ascii_case("bearer") {
        return None;
    }
    let rest = h[6..].trim_start();
    if rest.is_empty() {
        None
    } else {
        Some(rest)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_https_public_and_http_loopback() {
        assert!(validate_platform_url("https://identity.danlab.dev", "x").is_ok());
        assert!(validate_platform_url("http://127.0.0.1:8787", "x").is_ok());
        assert!(validate_platform_url("http://localhost:8787", "x").is_ok());
    }

    #[test]
    fn blocks_ssrf_shapes() {
        assert!(validate_platform_url("http://169.254.169.254/", "x").is_err());
        assert!(validate_platform_url("http://evil.example/", "x").is_err());
        assert!(validate_platform_url("https://10.0.0.5/secret", "x").is_err());
        assert!(validate_platform_url("https://metadata.google.internal/", "x").is_err());
    }

    #[test]
    fn bearer_is_case_insensitive() {
        assert_eq!(bearer_token("Bearer abc"), Some("abc"));
        assert_eq!(bearer_token("bearer abc"), Some("abc"));
        assert_eq!(bearer_token("BEARER abc"), Some("abc"));
        assert_eq!(bearer_token("Bearer "), None);
    }
}
