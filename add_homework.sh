#!/bin/bash
# Add a homework task to the homework app (https://vbuchatsky-source.github.io/maarehet/homework/)
# Usage: ./add_homework.sh <kid: adam|tom|אדם|טום> <subject> <description> [due YYYY-MM-DD or D.M.YYYY or ""] [source: וואטסאפ|וובטופ|ידני] [details] [origin] [teacher] [posted_at]
# posted_at: YYYY-MM-DD[THH:MM[:SS]] or D.M.YYYY[ HH:MM] (Israel time if no zone). Empty optional args stay null.
# Prints the inserted row as JSON. Exit 1 on error. Skips (exit 0, prints "DUPLICATE") if an open task with same kid+subject+description exists.
set -e
kid="$1"; subject="$2"; desc="$3"; due="$4"; src="${5:-ידני}"
details="$6"; origin="$7"; teacher="$8"; posted="$9"
case "$kid" in adam|אדם) kid=adam;; tom|טום) kid=tom;; *) echo "kid must be adam/tom" >&2; exit 1;; esac
[ -z "$subject" ] && { echo "subject required" >&2; exit 1; }
if [[ "$due" =~ ^([0-9]{1,2})[./]([0-9]{1,2})[./]([0-9]{4})$ ]]; then due=$(printf "%04d-%02d-%02d" "${BASH_REMATCH[3]}" "$((10#${BASH_REMATCH[2]}))" "$((10#${BASH_REMATCH[1]}))"); fi
[ -n "$due" ] && ! [[ "$due" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && { echo "bad due date: $due" >&2; exit 1; }
URL="https://uhwpebxwodcqwvzewsun.supabase.co/rest/v1/homework_tasks"
KEY=$(cat "$(dirname "$0")/anon.key")
body=$(python3 -c '
import json,sys,re,datetime as dt
from zoneinfo import ZoneInfo
k,s,d,u,src,details,origin,teacher,posted=sys.argv[1:]
def posted_at(v):
    v=(v or "").strip()
    if not v: return None
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        return dt.datetime.fromisoformat(v).replace(tzinfo=ZoneInfo("Asia/Jerusalem")).isoformat()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:?\d{2})?", v):
        x=v.replace(" ","T")
        if x.endswith("Z"): x=x[:-1]+"+00:00"
        t=dt.datetime.fromisoformat(x)
        if t.tzinfo is None: t=t.replace(tzinfo=ZoneInfo("Asia/Jerusalem"))
        return t.isoformat()
    m=re.fullmatch(r"(\d{1,2})[./](\d{1,2})[./](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?", v)
    if not m:
        raise SystemExit("bad posted_at: "+v)
    t=dt.datetime(int(m.group(3)), int(m.group(2)), int(m.group(1)),
                  int(m.group(4) or 0), int(m.group(5) or 0), int(m.group(6) or 0),
                  tzinfo=ZoneInfo("Asia/Jerusalem"))
    return t.isoformat()
print(json.dumps({
    "kid":k,"subject":s,"description":d,"due_date":u or None,"source":src,
    "details":details or None,"origin":origin or None,"teacher":teacher or None,
    "posted_at":posted_at(posted)
}))
' "$kid" "$subject" "$desc" "$due" "$src" "$details" "$origin" "$teacher" "$posted")
dup=$(python3 -c 'import urllib.parse as u,sys;print("kid=eq."+sys.argv[1]+"&deleted=is.false&done=is.false&subject=eq."+u.quote(sys.argv[2])+"&description=eq."+u.quote(sys.argv[3])+"&select=id")' "$kid" "$subject" "$desc")
if [ "$(curl -s "$URL?$dup" -H "apikey: $KEY" -H "Authorization: Bearer $KEY")" != "[]" ]; then echo DUPLICATE; exit 0; fi
out=$(curl -s -w '\n%{http_code}' -X POST "$URL" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' -H 'Prefer: return=representation' -d "$body")
code=$(tail -n1 <<<"$out"); echo "$(sed '$d' <<<"$out")"
[ "$code" = 201 ] || exit 1
