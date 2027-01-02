#!/usr/bin/env bash
# Public CI only reports the phase and exit status. Raw tool output stays on the runner.
set -euo pipefail
umask 077
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
quiet() {
  local label=$1
  shift
  echo "Checking $label"
  if "$@" >"$scratch/log" 2>&1; then
    echo "Passed $label"
  else
    local code=$?
    # Only static error categories and the numeric test line may leave the runner.
    if [[ "$label" = 'browser regression' ]]; then
      python3 -I - "$scratch/log" <<'PYTHON'
from pathlib import Path
import re
import sys

output = Path(sys.argv[1]).read_text(errors="replace")
categories = ("TimeoutError", "AssertionError", "strict mode violation", "browserType.launch", "TypeError", "SyntaxError", "ReferenceError")
category = next((kind for kind in categories if kind in output), "uncategorized")
match = re.search(r"web-smoke[.]ts:([0-9]{1,5}):[0-9]+", output)
line = match[1] if match else "unknown"
print(f"Failure marker {category} at web-smoke.ts:{line}")
PYTHON
    fi
    echo "::error::$label failed (exit $code). Reproduce locally using docs/CI.md."
    exit "$code"
  fi
}
tool() {
  local name=$1 url=$2 digest=$3
  quiet "download $name" curl -q -fsSL --proto '=https' --retry 3 --max-time 100 "$url" -o "$scratch/$name.tar.gz"
  printf '%s  %s\n' "$digest" "$scratch/$name.tar.gz" | quiet "verify $name" sha256sum -c -
  quiet "extract $name" tar -xzf "$scratch/$name.tar.gz" -C "$scratch" "$name"
}
case "${1:-}" in
  privacy)
    python3 -I .github/scripts/privacy.py
    tool gitleaks https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz 551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
    tool actionlint https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz 8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
    quiet 'workflow syntax' "$scratch/actionlint"
    base=${BASE_SHA:-}
    if [[ -n "$base" && "$base" != 0000000000000000000000000000000000000000 ]]; then
      [[ "$base" =~ ^[0-9a-f]{40}$ ]] || exit 2
      quiet 'comparison base' git cat-file -e "$base^{commit}"
      quiet 'patch whitespace' git diff --check "$base...HEAD"
      range="$base..HEAD"
    else
      range=HEAD
    fi
    quiet 'secret scan' "$scratch/gitleaks" git --redact=100 --no-banner --no-color --log-opts="$range" .
    ;;
  install)
    quiet 'locked dependencies' bun install --frozen-lockfile --ignore-scripts --registry=https://registry.npmjs.org
    ;;
  quality)
    quiet 'dependency audit' bun audit --audit-level=moderate --registry=https://registry.npmjs.org
    quiet 'types' bun run typecheck
    quiet 'lint' bun run lint
    quiet 'formatting' bun run format:check
    ;;
  test)
    quiet 'unit and integration tests' bun test --timeout 45000
    ;;
  build)
    quiet 'user web build' bun run build:web
    quiet 'admin web build' bun run --cwd apps/admin build
    quiet 'server bundle' bun build apps/server/src/index.ts --target=bun --outfile=apps/server/dist/server.js
    quiet 'CLI build' bun run build:cli
    quiet 'CLI smoke' apps/cli/dist/aa --help
    python3 -I .github/scripts/privacy.py apps/app/dist apps/admin/dist apps/server/dist
    ;;
  web)
    quiet 'Chromium dependencies' node node_modules/playwright-core/cli.js install --with-deps --only-shell chromium
    quiet 'browser regression' bun run test:web
    ;;
  *) echo 'Expected privacy, install, quality, test, build or web' >&2; exit 2 ;;
esac
