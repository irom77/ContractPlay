#!/usr/bin/env bash
set -euo pipefail

# Configure once with git config --local contractplay.icloudDrive <iCloudDrive path>
root=$(git config --local --get contractplay.icloudDrive || true)
if [[ ! -d "$root" ]]; then
  echo 'Set contractplay.icloudDrive to the mounted iCloudDrive directory.' >&2
  exit 1
fi
dir="$root/Backups/ContractPlay"
mkdir -p "$dir"
file="$dir/ContractPlay-$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short HEAD).bundle"
# Build outside iCloud Drive: its sync client locks a file just written there, so renaming it fails.
tmp=$(mktemp -d)
trap 'rm -f "$tmp/repo.bundle"; rmdir "$tmp"' EXIT
git bundle create "$tmp/repo.bundle" --all
git bundle verify "$tmp/repo.bundle" >/dev/null
if [[ -e "$file" ]]; then
  echo "$file already exists." >&2
  exit 1
fi
cp "$tmp/repo.bundle" "$file"
cmp "$tmp/repo.bundle" "$file"
echo "$file"
