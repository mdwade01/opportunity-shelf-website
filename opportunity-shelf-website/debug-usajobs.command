#!/bin/bash
cd "$(dirname "$0")"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
node scripts/refresh-opportunities.mjs --debug > .refresh-log.txt 2>&1
echo "Done. You can close this window."
