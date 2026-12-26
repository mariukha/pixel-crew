#!/bin/sh
# Mac: a double click puts Pixel Crew into the notch and opens it.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null; then echo "Pixel Crew needs Node 20 or newer: https://nodejs.org"; exit 1; fi
exec node bin/pixel-crew.js app
