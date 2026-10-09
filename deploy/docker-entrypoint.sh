#!/bin/sh
# مجلد البيانات (الملفات المرفوعة والنسخ الاحتياطية) قد يكون قرصًا دائمًا يُركّب بملكية root:
# نمنح ملكيته لمستخدم node ثم نشغّل الخادم بصلاحيات node (وليس root).
set -e
DATA_DIR="${DATA_DIR:-/app/server/data}"
mkdir -p "$DATA_DIR"
if [ "$(id -u)" = "0" ]; then
  chown -R node:node "$DATA_DIR" 2>/dev/null || true
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
