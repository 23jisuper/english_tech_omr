#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
npm run dev -- --host 0.0.0.0 --port 7100
