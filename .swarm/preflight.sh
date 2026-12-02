#!/usr/bin/env bash
# materials: type check and bundle, unit tests, text and no-remote checks.
set -e
cd "$(dirname "$0")/.."
npm run check
