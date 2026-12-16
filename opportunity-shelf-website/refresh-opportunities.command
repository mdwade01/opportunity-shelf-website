#!/bin/bash
# Double-click to rebuild the bookcase's listing file on this Mac (uses the keys in .env.local).
cd "$(dirname "$0")"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
npm run opportunities 2>&1 | tee .refresh-log.txt
echo
echo "Done. You can close this window."
