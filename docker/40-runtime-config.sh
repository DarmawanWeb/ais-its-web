#!/bin/sh
# Runs at container start (/docker-entrypoint.d) so one image serves every environment:
#   1. /config.js (window.__AIS_CONFIG__) from the container's VITE_* variables. Keys:
#      src/shared/config/env.ts. Empty variables are left out (the build-time default applies).
#   2. The Content-Security-Policy nginx include (/etc/nginx/runtime/csp.conf), allowing only the
#      origins this configuration uses: the API, realtime, Martin tiles, basemap style and raster
#      tile hosts, plus CSP_CONNECT_ORIGINS / CSP_IMG_ORIGINS (space-separated origins, e.g. the
#      vessel photo storage host = fleet's S3_PUBLIC_ENDPOINT, or the tile/glyph hosts a vector
#      style references). No "https:" / "ws:" wildcards: a script injection cannot reach other hosts.
# AIS_CONFIG_PATH / AIS_CSP_PATH override the output files (tests, image build).
set -eu

# Both files live in /etc/nginx/runtime, the only directory the server writes: a read-only root
# filesystem (Helm securityContext, compose read_only) mounts a writable volume there.
out="${AIS_CONFIG_PATH:-/etc/nginx/runtime/config.js}"
csp_out="${AIS_CSP_PATH:-/etc/nginx/runtime/csp.conf}"

# Defaults of src/shared/config/env.ts used when the variables are empty.
DEFAULT_OSM_TILES_URL='https://tile.openstreetmap.org/{z}/{x}/{y}.png'
DEFAULT_SATELLITE_TILES_URL='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

json_escape() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

entry() {
  eval "value=\${$2:-}"
  if [ -n "$value" ]; then
    printf '  "%s": "%s",\n' "$1" "$(json_escape "$value")"
  fi
}

{
  echo '// Generated at container start by /docker-entrypoint.d/40-runtime-config.sh.'
  echo 'window.__AIS_CONFIG__ = {'
  entry apiBaseUrl VITE_API_BASE_URL
  entry realtimeUrl VITE_REALTIME_URL
  entry realtimePath VITE_REALTIME_PATH
  entry mapStyleUrl VITE_MAP_STYLE_URL
  entry mapStyleLightUrl VITE_MAP_STYLE_LIGHT_URL
  entry osmTilesUrl VITE_MAP_OSM_TILES_URL
  entry satelliteTilesUrl VITE_MAP_SATELLITE_TILES_URL
  entry mapStyleAttribution VITE_MAP_STYLE_ATTRIBUTION
  entry defaultBasemap VITE_MAP_DEFAULT_BASEMAP
  entry tilesBaseUrl VITE_TILES_BASE_URL
  entry defaultLocale VITE_DEFAULT_LOCALE
  entry environment VITE_APP_ENV
  echo '};'
} > "$out"

# --- Content-Security-Policy -----------------------------------------------------------------

# Origin (scheme://host[:port]) of an absolute URL; nothing for a relative one (same origin).
# Tile template placeholders in the host ({s}, {a-c}) become a "*." wildcard.
origin_of() {
  case "$1" in
    http://* | https://* | ws://* | wss://*)
      printf '%s' "$1" | sed -E -e 's#^([A-Za-z]+://[^/?#]*).*$#\1#' -e 's#\{[^}]*\}#*#g' \
        -e 's#^([A-Za-z]+://)[^@/]*@#\1#'
      ;;
  esac
}

connect_src="'self' data: blob:"
img_src="'self' data: blob:"

# add_source <connect|img|both> <origin>: appends a well-formed origin once.
add_source() {
  src="$2"
  [ -n "$src" ] || return 0
  case "$src" in
    *[!A-Za-z0-9.:/*-]*)
      echo "40-runtime-config.sh: ignoring CSP origin '$src'" >&2
      return 0
      ;;
  esac
  if [ "$1" != img ]; then
    case " $connect_src " in *" $src "*) ;; *) connect_src="$connect_src $src" ;; esac
  fi
  if [ "$1" != connect ]; then
    case " $img_src " in *" $src "*) ;; *) img_src="$img_src $src" ;; esac
  fi
}

# add_url <connect|img|both> <url>: the URL's origin; a realtime origin also gets its
# WebSocket (or HTTP polling) twin, since socket.io starts with polling and upgrades.
add_url() {
  origin="$(origin_of "$2")"
  [ -n "$origin" ] || return 0
  add_source "$1" "$origin"
}

add_realtime() {
  origin="$(origin_of "$1")"
  [ -n "$origin" ] || return 0
  host="${origin#*://}"
  case "$origin" in
    https://* | wss://*) add_source connect "https://$host"; add_source connect "wss://$host" ;;
    http://* | ws://*) add_source connect "http://$host"; add_source connect "ws://$host" ;;
  esac
}

add_url connect "${VITE_API_BASE_URL:-}"
add_realtime "${VITE_REALTIME_URL:-}"
add_url both "${VITE_TILES_BASE_URL:-}"
add_url both "${VITE_MAP_STYLE_URL:-}"
add_url both "${VITE_MAP_STYLE_LIGHT_URL:-}"
add_url both "${VITE_MAP_OSM_TILES_URL:-$DEFAULT_OSM_TILES_URL}"
add_url both "${VITE_MAP_SATELLITE_TILES_URL:-$DEFAULT_SATELLITE_TILES_URL}"
for origin in ${CSP_CONNECT_ORIGINS:-}; do add_source connect "$origin"; done
for origin in ${CSP_IMG_ORIGINS:-}; do add_source img "$origin"; done

policy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src $img_src; font-src 'self' data:; connect-src $connect_src; worker-src 'self' blob:; child-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"

{
  echo '# Generated at container start by /docker-entrypoint.d/40-runtime-config.sh.'
  echo "add_header Content-Security-Policy \"$policy\" always;"
} > "$csp_out"

echo "40-runtime-config.sh: wrote $out and $csp_out"
