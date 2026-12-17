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
tmp=$(mktemp -d "$dir/.backup.XXXXXXXX")
trap 'unlink "$tmp/repo.bundle" 2>/dev/null || true; rmdir "$tmp"' EXIT
git bundle create "$tmp/repo.bundle" --all
git bundle verify "$tmp/repo.bundle" >/dev/null
mv -n "$tmp/repo.bundle" "$file"
test ! -e "$tmp/repo.bundle"
echo "$file"
