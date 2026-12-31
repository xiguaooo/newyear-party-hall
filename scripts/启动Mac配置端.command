#!/bin/bash
cd "$(dirname "$0")" || exit 1
chmod +x ./party-config-tool 2>/dev/null || true
exec ./party-config-tool
