#!/bin/sh
# Genera los PNG a partir de iconos/icono.svg con Chrome.
cd "$(dirname "$0")/.." || exit 1
for n in 180 192 512; do
  printf '<body style="margin:0;background:#000"><img src="../iconos/icono.svg" width="%s" height="%s" style="display:block">' "$n" "$n" > revision/icono.html
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$PWD/revision/perfil-iconos" --use-mock-keychain \
    --no-first-run --hide-scrollbars --force-device-scale-factor=1 --window-size=512,512 --screenshot="$PWD/revision/i.png" "file://$PWD/revision/icono.html" 2>/dev/null
  sips -c "$n" "$n" --cropOffset 0 1 revision/i.png --out "iconos/icono-$n.png" >/dev/null
done
rm -rf revision/perfil-iconos revision/icono.html revision/i.png
