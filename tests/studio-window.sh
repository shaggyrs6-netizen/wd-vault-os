#!/bin/bash
set -eu
tmp=$(mktemp -d)
echo "Test output in $tmp"
timeout 25 bwrap --die-with-parent --unshare-net --unshare-pid --ro-bind /usr /usr --ro-bind /etc /etc --symlink usr/lib /lib --symlink usr/lib /lib64 --symlink usr/bin /bin --dev /dev --proc /proc --tmpfs /tmp --tmpfs /run --bind "$tmp" "$tmp" --ro-bind "$PWD" /work --chdir /work --clearenv --setenv PATH /usr/bin --setenv HOME "$tmp" --setenv LANG C.UTF-8 /usr/bin/electron43 --ozone-platform=headless --disable-gpu --disable-background-networking tests/studio-window.cjs
