#!/bin/bash
# Add a homework task to the homework app (https://vbuchatsky-source.github.io/maarehet/homework/)
# Usage: ./add_homework.sh <kid: adam|tom|אדם|טום> <subject> <description> [due YYYY-MM-DD or D.M.YYYY or ""] [source: וואטסאפ|וובטופ|ידני]
# Prints the inserted row as JSON. Exit 1 on error. Skips (exit 0, prints "DUPLICATE") if an open task with same kid+subject+description exists.
set -e
kid="$1"; subject="$2"; desc="$3"; due="$4"; src="${5:-ידני}"
case "$kid" in adam|אדם) kid=adam;; tom|טום) kid=tom;; *) echo "kid must be adam/tom" >&2; exit 1;; esac
[ -z "$subject" ] && { echo "subject required" >&2; exit 1; }
if [[ "$due" =~ ^([0-9]{1,2})[./]([0-9]{1,2})[./]([0-9]{4})$ ]]; then due=$(printf "%04d-%02d-%02d" "${BASH_REMATCH[3]}" "$((10#${BASH_REMATCH[2]}))" "$((10#${BASH_REMATCH[1]}))"); fi
[ -n "$due" ] && ! [[ "$due" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && { echo "bad due date: $due" >&2; exit 1; }
URL="https://uhwpebxwodcqwvzewsun.supabase.co/rest/v1/homework_tasks"
KEY=$(cat "$(dirname "$0")/anon.key")
body=$(python3 -c 'import json,sys;k,s,d,u,src=sys.argv[1:];print(json.dumps({"kid":k,"subject":s,"description":d,"due_date":u or None,"source":src}))' "$kid" "$subject" "$desc" "$due" "$src")
dup=$(python3 -c 'import urllib.parse as u,sys;print("kid=eq."+sys.argv[1]+"&deleted=is.false&done=is.false&subject=eq."+u.quote(sys.argv[2])+"&description=eq."+u.quote(sys.argv[3])+"&select=id")' "$kid" "$subject" "$desc")
if [ "$(curl -s "$URL?$dup" -H "apikey: $KEY" -H "Authorization: Bearer $KEY")" != "[]" ]; then echo DUPLICATE; exit 0; fi
out=$(curl -s -w '\n%{http_code}' -X POST "$URL" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' -H 'Prefer: return=representation' -d "$body")
code=$(tail -n1 <<<"$out"); echo "$(sed '$d' <<<"$out")"
[ "$code" = 201 ] || exit 1
