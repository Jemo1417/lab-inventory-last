#!/usr/bin/env bash
# Verified GitHub synchronization helper for TechnoLabs (technolabs.online).
# Usage: bash scripts/sync-github.sh [REMOTE_URL] [COMMIT_MESSAGE]
set -euo pipefail

REMOTE_URL="${1:-}"
COMMIT_MSG="${2:-Sync TechnoLabs production codebase and Cloudflare Pages config}"

echo "==> 1/4 Verifying Cloudflare Pages configuration..."
npm run cf:verify

echo "==> 2/4 Running TypeScript lint & automated unit tests..."
npm run lint
npm test

echo "==> 3/4 Building production bundle..."
npm run build

echo "==> 4/4 Preparing Git repository on branch 'main'..."
if [ ! -d .git ]; then
  git init -b main
fi

if [ -n "$REMOTE_URL" ]; then
  if git remote get-url origin >/dev/null 2>&1; then
    git remote set-url origin "$REMOTE_URL"
  else
    git remote add origin "$REMOTE_URL"
  fi
fi

git add -A
if git diff --cached --quiet; then
  echo "No staged changes to commit."
else
  git commit -m "$COMMIT_MSG"
fi

if git remote get-url origin >/dev/null 2>&1; then
  git push -u origin main
  echo "Pushed to origin/main — GitHub Actions will deploy technolabs.online automatically."
else
  echo "No Git remote 'origin' configured yet. Re-run with:"
  echo "  bash scripts/sync-github.sh https://github.com/<your-org>/<your-repo>.git"
fi
