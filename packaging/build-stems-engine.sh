#!/usr/bin/env bash
set -euo pipefail

# Build portable Demucs engine bundle for Cloudflare R2 distribution.
# Usage: ./packaging/build-stems-engine.sh [cpu|cuda] [out-dir]
DEVICE="${1:-cpu}"
OUT_DIR="${2:-dist-engines}"
PLATFORM="linux-x64"
BUNDLE_NAME="demucs-${DEVICE}-${PLATFORM}-v1"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

mkdir -p "$OUT_DIR"

echo "==> Creating isolated venv for ${BUNDLE_NAME}"
python3 -m venv "$WORK_DIR/engine"
"$WORK_DIR/engine/bin/pip" install --upgrade pip wheel

if [ "$DEVICE" = "cpu" ]; then
  "$WORK_DIR/engine/bin/pip" install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
else
  "$WORK_DIR/engine/bin/pip" install torch torchaudio
fi

"$WORK_DIR/engine/bin/pip" install demucs

echo "==> Packing ${OUT_DIR}/${BUNDLE_NAME}.tar.zst"
tar -C "$WORK_DIR/engine" -cf - . | zstd -T0 -10 -o "${OUT_DIR}/${BUNDLE_NAME}.tar.zst"
sha256sum "${OUT_DIR}/${BUNDLE_NAME}.tar.zst" > "${OUT_DIR}/${BUNDLE_NAME}.tar.zst.sha256"

echo "==> Done:"
ls -lh "${OUT_DIR}/${BUNDLE_NAME}.tar.zst" "${OUT_DIR}/${BUNDLE_NAME}.tar.zst.sha256"
