#!/bin/bash
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "usage: linux-browser-deps.sh <output-dir>" >&2
  exit 2
fi

out=$(mkdir -p "$1" && cd "$1" && pwd)
aptstate="$out/apt-state"
listdir="$aptstate/lists"
archdir="$aptstate/archives"
debdir="$out/debs"
rootdir="$out/root"
mkdir -p "$listdir/partial" "$archdir/partial" "$debdir" "$rootdir"

apt_opts=(
  -o "Dir::State::Lists=$listdir"
  -o "Dir::Cache::Archives=$archdir"
  -o "Debug::NoLocking=1"
  -o "APT::Sandbox::User=root"
)

direct_packages=(
  libglib2.0-0t64
  libnspr4
  libnss3
  libatk1.0-0t64
  libatk-bridge2.0-0t64
  libdbus-1-3
  libx11-6
  libxcomposite1
  libxdamage1
  libxext6
  libxfixes3
  libxrandr2
  libgbm1
  libexpat1
  libxcb1
  libxkbcommon0
  libudev1
  libasound2t64
  libatspi2.0-0t64
)

apt-get "${apt_opts[@]}" update

packages=$(
  apt-cache "${apt_opts[@]}" depends --recurse --no-recommends --no-suggests \
    --no-conflicts --no-breaks --no-replaces --no-enhances --no-pre-depends \
    "${direct_packages[@]}" |
    sed -n 's/^\([A-Za-z0-9][A-Za-z0-9+.-]*\)$/\1/p' |
    grep -Ev '^libc6$' |
    sort -u
)

if [ -z "$packages" ]; then
  echo "apt dependency closure was empty" >&2
  exit 1
fi

cd "$debdir"
apt-get "${apt_opts[@]}" download $packages

shopt -s nullglob
debs=("$debdir"/*.deb)
if [ "${#debs[@]}" -eq 0 ]; then
  echo "apt downloaded no browser dependency packages" >&2
  exit 1
fi

for deb in "${debs[@]}"; do
  dpkg-deb -x "$deb" "$rootdir"
done

printf 'downloaded_debs=%s\n' "${#debs[@]}"
printf 'runtime_root=%s\n' "$rootdir"
