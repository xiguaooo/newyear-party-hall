#!/bin/bash
cd "$(dirname "$0")" || exit 1
chmod +x ./newyear-party-hall 2>/dev/null || true
exec ./newyear-party-hall
