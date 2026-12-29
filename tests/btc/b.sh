#!/bin/bash
# b.sh <out>   builds the btc file
cd "$(dirname "$0")"; NODE_USE_ENV_PROXY=1 node --no-warnings build.mjs "../../Oshi Crew 3.6.js" "../../Oshi 6.3.1.js" /tmp/claude-0/s/002277451498/scratchpad/acorn "$1" 2>&1 | grep -v "^    at\|^$\|\^\|^lifted" | tail -6
