#!/bin/bash
set -eu
umask 077
cd "$(dirname "$0")"
sha256sum --quiet -c CHECK
exec /usr/bin/python -IBu lab.py "$@"
