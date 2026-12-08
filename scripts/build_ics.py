#!/usr/bin/env python3
"""Check data/deadlines.json and build the subscribable calendar feed.

Usage: python3 scripts/build_ics.py data/deadlines.json _site/deadlines.ics

Exits with an error if an entry is malformed, so a bad pull request
fails its check on GitHub before anything is published.
"""
import json
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

REQUIRED = ["id", "type", "title", "deadline", "link"]
TYPES = {"job", "conference"}


def validate(items):
    errors, seen = [], set()
    for n, it in enumerate(items, 1):
        label = f"entry {n} ({it.get('id') or it.get('title') or '?'})"
        for key in REQUIRED:
            if not str(it.get(key, "")).strip():
                errors.append(f"{label}: missing '{key}'")
        if it.get("type") and it["type"] not in TYPES:
            errors.append(f"{label}: type must be one of {sorted(TYPES)}")
        if it.get("deadline"):
            try:
                date.fromisoformat(it["deadline"])
            except ValueError:
                errors.append(f"{label}: deadline must look like 2027-01-31")
        if it.get("link") and not re.match(r"^https?://", it["link"]):
            errors.append(f"{label}: link must start with http:// or https://")
        if it.get("id") in seen:
            errors.append(f"{label}: duplicate id")
        seen.add(it.get("id"))
    return errors


def esc(text):
    return (str(text).replace("\\", "\\\\").replace(";", "\\;")
            .replace(",", "\\,").replace("\n", "\\n"))


def fold(line):
    """Fold lines longer than 75 octets (RFC 5545)."""
    raw = line.encode("utf-8")
    if len(raw) <= 75:
        return line
    parts, cur = [], b""
    for ch in line:
        b = ch.encode("utf-8")
        if len(cur) + len(b) > (75 if not parts else 74):
            parts.append(cur.decode("utf-8"))
            cur = b""
        cur += b
    parts.append(cur.decode("utf-8"))
    return "\r\n ".join(parts)


def build_ics(items):
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//deneb-deadlines//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:DENeB deadlines",
        "X-WR-CALDESC:Application and submission deadlines from the DENeB newsletter",
        "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
        "X-PUBLISHED-TTL:PT12H",
    ]
    for it in items:
        d = date.fromisoformat(it["deadline"])
        kind = "Application" if it["type"] == "job" else "Submission"
        who = f" ({it['organiser']})" if it.get("organiser") else ""
        desc = [f"{kind} deadline{who}."]
        if it.get("location"):
            desc.append(f"Where: {it['location']}")
        if it.get("event_dates"):
            desc.append(f"When: {it['event_dates']}")
        desc.append(f"Details: {it['link']}")
        desc.append("Always check the official announcement.")
        lines += [
            "BEGIN:VEVENT",
            f"UID:{it['id']}@deneb-deadlines",
            f"DTSTAMP:{stamp}",
            f"DTSTART;VALUE=DATE:{d:%Y%m%d}",
            f"DTEND;VALUE=DATE:{d + timedelta(days=1):%Y%m%d}",
            "SUMMARY:" + esc("Deadline: " + it["title"]),
            f"DESCRIPTION:{esc(chr(10).join(desc))}",
            f"URL:{it['link']}",
            "TRANSP:TRANSPARENT",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return "\r\n".join(fold(l) for l in lines) + "\r\n"


def main():
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    data = json.loads(src.read_text(encoding="utf-8"))
    items = data.get("items", [])
    errors = validate(items)
    if errors:
        print("Problems in", src, *errors, sep="\n  ")
        sys.exit(1)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(build_ics(items), encoding="utf-8", newline="")
    print(f"OK: {len(items)} entries -> {out}")


if __name__ == "__main__":
    main()
