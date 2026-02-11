#!/bin/sh
set -e

REVOLT_TOML="/Revolt.toml"

# Resolve a config value: Docker env var overrides Revolt.toml
# Usage: resolve ENV_VAR_NAME '.toml.path'
resolve() {
    env_var="$1"
    toml_path="$2"

    # Check env var first (override)
    eval "env_val=\$$env_var"
    if [ -n "$env_val" ]; then
        echo "$env_val"
        return
    fi

    # Fall back to Revolt.toml
    if [ -f "$REVOLT_TOML" ]; then
        val=$(yq -p=toml "$toml_path" "$REVOLT_TOML" 2>/dev/null)
        if [ -n "$val" ] && [ "$val" != "null" ]; then
            echo "$val"
            return
        fi
    fi
}

build_env_js() {
    # Resolve each variable: env var overrides TOML
    API_URL="${VITE_API_URL:-}"
    WS_URL=$(resolve VITE_WS_URL '.hosts.events')
    MEDIA_URL=$(resolve VITE_MEDIA_URL '.hosts.autumn')
    PROXY_URL=$(resolve VITE_PROXY_URL '.hosts.january')
    HCAPTCHA=$(resolve VITE_HCAPTCHA_SITEKEY '.api.security.captcha.hcaptcha_sitekey')
    MAX_REPLIES=$(resolve VITE_CFG_MAX_REPLIES '.features.limits.global.message_replies')
    MAX_ATTACHMENTS=$(resolve VITE_CFG_MAX_ATTACHMENTS '.features.limits.default.message_attachments')
    MAX_EMOJI=$(resolve VITE_CFG_MAX_EMOJI '.features.limits.global.server_emoji')
    MAX_FILE_SIZE=$(resolve VITE_CFG_MAX_FILE_SIZE '.features.limits.default.file_upload_size_limit.attachments')

    # Build JSON — only include non-empty values
    env_json="{"
    first=true

    add_field() {
        key="$1"; val="$2"
        [ -z "$val" ] && return
        if [ "$first" = true ]; then first=false; else env_json="${env_json}, "; fi
        env_json="${env_json}\"$key\": \"$val\""
    }

    add_field "VITE_API_URL" "$API_URL"
    add_field "VITE_WS_URL" "$WS_URL"
    add_field "VITE_MEDIA_URL" "$MEDIA_URL"
    add_field "VITE_PROXY_URL" "$PROXY_URL"
    add_field "VITE_HCAPTCHA_SITEKEY" "$HCAPTCHA"
    add_field "VITE_CFG_MAX_REPLIES" "$MAX_REPLIES"
    add_field "VITE_CFG_MAX_ATTACHMENTS" "$MAX_ATTACHMENTS"
    add_field "VITE_CFG_MAX_EMOJI" "$MAX_EMOJI"
    add_field "VITE_CFG_MAX_FILE_SIZE" "$MAX_FILE_SIZE"

    # Pass through Sentry env vars (not sourced from TOML)
    add_field "VITE_SENTRY_DSN" "${VITE_SENTRY_DSN:-}"
    add_field "VITE_SENTRY_TUNNEL" "${VITE_SENTRY_TUNNEL:-}"

    env_json="${env_json}}"
    echo "<script>window.__ENV__ = ${env_json};</script>"
}

ENV_JS=$(build_env_js)

echo "Injecting runtime environment variables into HTML file..."
html_file="/usr/share/nginx/html/index.html"
if [ -f "$html_file" ]; then
    if [ -f "$REVOLT_TOML" ]; then
        echo "Reading configuration from $REVOLT_TOML"
    else
        echo "Warning: $REVOLT_TOML not found, using env vars and defaults only"
    fi

    if [ -w "$html_file" ]; then
        if grep -q '</head>' "$html_file"; then
            if sed -i 's|</head>|'"${ENV_JS}"'\n</head>|g' "$html_file"; then
                echo "Configuration injected successfully"
            else
                echo "Error: sed command failed"
                exit 1
            fi
        else
            echo "Warning: </head> tag not found in HTML file"
        fi
    else
        echo "Error: No write permissions to HTML file"
        exit 1
    fi
else
    echo "Warning: HTML file not found at $html_file"
fi

echo "Starting nginx..."
exec nginx -g 'daemon off;'
