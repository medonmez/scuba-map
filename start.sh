#!/bin/sh
# Scuba Map: yerel sunucuyu başlatır ve tarayıcıda açar.  Kullanım: ./start.sh [port]
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then PY=python3
elif command -v python >/dev/null 2>&1 && python -c 'import sys; sys.exit(sys.version_info[0] < 3)'; then PY=python
else echo "Python 3 gerekli: https://www.python.org/downloads/" >&2; exit 1; fi
exec "$PY" tools/serve.py "$@" --open
