#!/bin/sh
set -e

# Note: Script should have proper permissions via Dockerfile

build_env_js() {
    env_vars="{"
    first=true

    # Get all environment variables that start with VITE_
    for var in $(env | grep '^VITE_' | cut -d'=' -f1); do
        # Use eval to get the value of the variable indirectly
        eval "value=\$$var"
        if [ "$first" = true ]; then
            first=false
        else
            env_vars="${env_vars}, "
        fi
        env_vars="${env_vars}\"$var\": \"$value\""
    done

    env_vars="${env_vars}}"
    # Build the javascript object
    echo "<script>window.__ENV__ = ${env_vars};</script>"
}

ENV_JS=$(build_env_js)

echo "Injecting runtime environment variables into HTML file..."
html_file="/usr/share/nginx/html/index.html"
if [ -f "$html_file" ]; then
    echo "HTML file found at $html_file"
    echo "Current user: $(whoami)"
    echo "File permissions: $(ls -la "$html_file")"
    echo "Directory permissions: $(ls -lad /usr/share/nginx/html)"

    # Ensure we have write permissions
    if [ -w "$html_file" ]; then
        echo "Have write permissions to HTML file"
        # Check if </head> exists
        if grep -q '</head>' "$html_file"; then
            echo "Found </head> tag, injecting environment variables..."
            if sed -i 's|</head>|'"${ENV_JS}"'\n</head>|g' "$html_file"; then
                echo "Injection completed successfully"
                # Verify the injection worked
                if grep -q 'window.__ENV__' "$html_file"; then
                    echo "Verification: Environment variables successfully injected"
                else
                    echo "Warning: Environment variables may not have been injected properly"
                fi
            else
                echo "Error: sed command failed"
                exit 1
            fi
        else
            echo "Warning: </head> tag not found in HTML file"
            echo "HTML file content preview:"
            head -20 "$html_file"
        fi
    else
        echo "Error: No write permissions to HTML file"
        ls -la "$html_file"
        exit 1
    fi
else
    echo "Warning: HTML file not found at $html_file"
fi

echo "Starting nginx..."
exec nginx -g 'daemon off;'
