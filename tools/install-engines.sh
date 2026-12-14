#!/usr/bin/env bash
# Install the pinned FilmCraft and EffectCraft release builds into a user prefix.
set -euo pipefail
PREFIX="${CRAFT_PREFIX:-$HOME/.local/opt/craft}"
FC=0.21.1; EC=0.26.0
mkdir -p "$PREFIX"; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
gh release download "v$FC" -R storytold/filmcraft -p "filmcraft-$FC-linux-x86_64.tar.gz" -D "$tmp"
gh release download "v$EC" -R storytold/effectcraft -p "effectcraft-$EC-linux-x86_64.tar.gz" -D "$tmp"
for f in "$tmp"/*.tar.gz; do tar xzf "$f" -C "$PREFIX"; done
echo "FILMCRAFT=$PREFIX/filmcraft-$FC-linux-x86_64/bin/filmcraft-cli"
echo "EFFECTCRAFT=$PREFIX/effectcraft-$EC-linux-x86_64/bin/effectcraft-cli"
