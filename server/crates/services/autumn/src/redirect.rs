//! dablo: absolute redirect targets.
//!
//! Autumn is served behind a path prefix (e.g. `/autumn`), so a root-relative
//! `Location` such as `/attachments/<id>/<name>` escapes the prefix. Build the
//! redirect from the configured public autumn host instead.

use url_escape::encode_component;

/// Absolute URL of the original file: `{autumn_host}/{tag}/{file_id}/{filename}`,
/// with the filename percent-encoded as a URL path component.
pub fn original_file_url(autumn_host: &str, tag: &str, file_id: &str, filename: &str) -> String {
    format!(
        "{}/{tag}/{file_id}/{}",
        autumn_host.trim_end_matches('/'),
        encode_component(filename)
    )
}

#[cfg(test)]
mod tests {
    use super::original_file_url;

    #[test]
    fn absolute_url_from_host() {
        assert_eq!(
            original_file_url(
                "https://dablo.kildall.ar/autumn",
                "attachments",
                "01ABC",
                "photo.png"
            ),
            "https://dablo.kildall.ar/autumn/attachments/01ABC/photo.png"
        );
    }

    #[test]
    fn trailing_slash_host() {
        assert_eq!(
            original_file_url("https://x.test/autumn/", "icons", "1", "a.png"),
            "https://x.test/autumn/icons/1/a.png"
        );
    }

    #[test]
    fn filename_is_percent_encoded() {
        assert_eq!(
            original_file_url("https://x.test", "attachments", "1", "my file#1.png"),
            "https://x.test/attachments/1/my%20file%231.png"
        );
        assert!(original_file_url("https://x.test", "attachments", "1", "a/b?.png")
            .ends_with("/1/a%2Fb%3F.png"));
    }
}
