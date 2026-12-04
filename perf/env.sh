# Wallet secrets live in gitignored .env.perf. A value already set in the
# environment is left as it is.

load_perf_env() {
  local root="$1"
  local file="$root/.env.perf"
  local line key value
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ "$line" =~ ^[[:space:]]*$ ]] && continue
    [[ "$line" == *=* ]] || continue
    key="${line%%=*}"
    key="${key#"${key%%[![:space:]]*}"}"
    key="${key%"${key##*[![:space:]]}"}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    value="${line#*=}"
    value="${value%$'\r'}"
    if [[ "$value" == \"*\" ]]; then
      value="${value:1:${#value}-2}"
    elif [[ "$value" == \'*\' ]]; then
      value="${value:1:${#value}-2}"
    fi
    if [[ -z "${!key:-}" ]]; then
      export "$key=$value"
    fi
  done < "$file"
}

require_perf_secrets() {
  if [[ -z "${DEFAULT_HD_ACCOUNT_SEED_PHRASE:-}" || -z "${DEFAULT_PASSWORD:-}" ]]; then
    echo "Set DEFAULT_HD_ACCOUNT_SEED_PHRASE and DEFAULT_PASSWORD in .env.perf." >&2
    exit 1
  fi
}
