#!/usr/bin/env bash
set -euo pipefail

: "${APPLE_CERTIFICATE:?Configure APPLE_CERTIFICATE in GitHub Actions secrets}"
: "${APPLE_CERTIFICATE_PASSWORD:?Configure APPLE_CERTIFICATE_PASSWORD in GitHub Actions secrets}"
: "${APPLE_SIGNING_IDENTITY:?Configure APPLE_SIGNING_IDENTITY in GitHub Actions secrets}"
: "${APPLE_ID:?Configure APPLE_ID in GitHub Actions secrets}"
: "${APPLE_PASSWORD:?Configure APPLE_PASSWORD in GitHub Actions secrets}"
: "${APPLE_TEAM_ID:?Configure APPLE_TEAM_ID in GitHub Actions secrets}"

if [[ "$APPLE_SIGNING_IDENTITY" != 'Developer ID Application: '* ]]; then
  echo 'APPLE_SIGNING_IDENTITY must name a Developer ID Application certificate.' >&2
  exit 1
fi

case "${MOFLI_RELEASE_TARGET:-}" in
  aarch64-apple-darwin) dmg_arch=aarch64 ;;
  x86_64-apple-darwin) dmg_arch=x64 ;;
  *) echo 'Set MOFLI_RELEASE_TARGET to a supported macOS Rust target.' >&2; exit 1 ;;
esac

npm run tauri -- "$@"

target_dir=$(cargo metadata --manifest-path src-tauri/Cargo.toml --no-deps --format-version 1 | jq -er '.target_directory')
version=$(node -p 'require("./src-tauri/tauri.conf.json").version')
bundle_dir="$target_dir/$MOFLI_RELEASE_TARGET/release/bundle"
app_bundle="$bundle_dir/macos/Mofli.app"
dmg="$bundle_dir/dmg/Mofli_${version}_${dmg_arch}.dmg"
developer_id_requirement='anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists'

codesign --verify --deep --strict --verbose=2 -R="$developer_id_requirement" "$app_bundle"
xcrun stapler validate "$app_bundle"
spctl --assess --type execute --verbose=2 "$app_bundle"

codesign --verify --strict --verbose=2 -R="$developer_id_requirement" "$dmg"
notarization=$(xcrun notarytool submit "$dmg" --wait --output-format json \
  --apple-id "$APPLE_ID" --password "$APPLE_PASSWORD" --team-id "$APPLE_TEAM_ID")
printf '%s\n' "$notarization"
jq -e '.status == "Accepted"' <<< "$notarization" > /dev/null
xcrun stapler staple "$dmg"
xcrun stapler validate "$dmg"
spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
