#!/bin/bash
# Double-click this file (macOS) to run Opportunity Shelf at http://localhost:5173
cd "$(dirname "$0")"
if ! command -v npm >/dev/null 2>&1; then
  echo "Node.js isn't installed. Get the LTS version from https://nodejs.org, then double-click this file again."
  read -n 1 -s -r -p "Press any key to close."
  exit 1
fi
# Install packages on the first run, and again whenever package-lock.json changes.
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  echo "Installing packages (about a minute)..."
  npm install || { read -n 1 -s -r -p "Install failed. Press any key to close."; exit 1; }
fi
( sleep 3; open "http://localhost:5173" ) &
echo "Opportunity Shelf is running at http://localhost:5173  (close this window to stop it)"
npm run dev
