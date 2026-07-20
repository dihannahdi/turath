#!/usr/bin/env python3
"""
turath.py — fetch cited ibaroh (passages) from classical Islamic books via
the Sahifah HTTP API (https://sahifah.online).

Standard-library only (urllib) — nothing to install. Works on Windows and
Linux/macOS alike.

Usage:
    python turath.py search "<query>" [--max N] [--mutabar-only] [--include-ai]
    python turath.py ibaroh <book_id> <toc_id>

Environment:
    SAHIFAH_API_KEY   Required. Your researcher API key (bm_...).
    SAHIFAH_API_BASE  Optional. Defaults to https://sahifah.online.

Exit codes: 0 on success, 1 on any error (missing key, bad arguments,
network error, or a non-2xx response from the API).

Security note: the API key is read from the environment only. It is never
printed, logged, or written to any file by this script.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any

# Force UTF-8 stdout/stderr so Arabic ibaroh prints on any console — on Windows
# the default cp1252 codec raises UnicodeEncodeError on Arabic text.
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except (AttributeError, ValueError):  # a stream without reconfigure()
    pass

DEFAULT_API_BASE = "https://sahifah.online"
TIMEOUT_SECONDS = 15
MAX_RESULTS_DEFAULT = 10
MAX_RESULTS_CAP = 50
ADAB_REMINDER = (
    "Verify each quotation against the primary source (kitab/page/juz) "
    "before final reliance -- adab of naql."
)


def eprint(*args: Any) -> None:
    print(*args, file=sys.stderr)


def get_api_base() -> str:
    base = os.environ.get("SAHIFAH_API_BASE", "").strip()
    if not base:
        base = DEFAULT_API_BASE
    return base.rstrip("/")


def get_api_key() -> str | None:
    key = os.environ.get("SAHIFAH_API_KEY", "").strip()
    return key or None


def require_api_key() -> str:
    key = get_api_key()
    if not key:
        eprint(
            "No Sahifah API key configured.\n"
            "Set SAHIFAH_API_KEY to your researcher key (bm_...) before "
            "running this script, e.g.:\n"
            "  export SAHIFAH_API_KEY=bm_your_key_here      # bash/zsh\n"
            '  $env:SAHIFAH_API_KEY = "bm_your_key_here"     # PowerShell'
        )
        sys.exit(1)
    return key


def describe_http_error(status: int, body_message: str | None) -> str:
    if status == 400:
        return "Bad request" + (f": {body_message}" if body_message else " (empty or invalid query).")
    if status == 401:
        return "Unauthorized: the Sahifah API key is missing or invalid."
    if status == 403:
        return "Forbidden: this API key does not have permission for this endpoint."
    if status == 429:
        return "Rate limited by the Sahifah API. Wait a moment before retrying."
    if status >= 500:
        return f"Sahifah API server error (HTTP {status}). Try again shortly."
    return f"Sahifah API request failed (HTTP {status})" + (f": {body_message}" if body_message else ".")


def post_json(path: str, api_key: str, payload: dict[str, Any]) -> dict[str, Any]:
    url = get_api_base() + path
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-API-Key": api_key,
            "User-Agent": "turath-skill/0.1 (+https://sahifah.online)",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        body_message = None
        try:
            raw = e.read().decode("utf-8", errors="replace")
            if raw:
                parsed = json.loads(raw)
                if isinstance(parsed, dict) and "message" in parsed:
                    body_message = str(parsed["message"])
        except Exception:
            pass
        eprint(describe_http_error(e.code, body_message))
        sys.exit(1)
    except urllib.error.URLError as e:
        reason = getattr(e, "reason", e)
        if "timed out" in str(reason).lower():
            eprint(f"Sahifah API request to {path} timed out after {TIMEOUT_SECONDS}s.")
        else:
            eprint(f"Could not reach the Sahifah API ({reason}).")
        sys.exit(1)
    except json.JSONDecodeError:
        eprint("Sahifah API returned a response that could not be parsed as JSON.")
        sys.exit(1)


def format_hierarchy(hierarchy: Any) -> str | None:
    if not hierarchy or not isinstance(hierarchy, list):
        return None
    return " > ".join(str(h) for h in hierarchy)


def format_location(page: Any, part: Any) -> str | None:
    parts = []
    if part not in (None, ""):
        parts.append(f"juz/part {part}")
    if page not in (None, ""):
        parts.append(f"p. {page}")
    return ", ".join(parts) if parts else None


def print_search_results(resp: dict[str, Any], mutabar_only: bool, include_ai: bool) -> None:
    results = resp.get("results") or []
    note = ""

    if mutabar_only:
        # The backend applies the mu'tabar filter authoritatively (it drops
        # books curated as non-mu'tabar); these results are already restricted.
        note = "\n(Restricted to mu'tabar/authoritative kitab, server-side.)"

    query = resp.get("query", "")
    result_count = resp.get("result_count", len(results))
    print(f'Search: "{query}" -- {len(results)} of {result_count} result(s) shown.{note}')

    meta_bits = []
    if resp.get("detected_language"):
        meta_bits.append(f"language: {resp['detected_language']}")
    if resp.get("detected_domain"):
        meta_bits.append(f"domain: {resp['detected_domain']}")
    if meta_bits:
        print(f"({', '.join(meta_bits)})")
    if resp.get("translated_terms"):
        print(f"Translated terms considered: {', '.join(resp['translated_terms'])}")
    print()

    if not results:
        print("No passages matched.")

    for i, r in enumerate(results, start=1):
        book_bits = [r.get("book_name"), f"— {r['author_name']}" if r.get("author_name") else None]
        book_line = " ".join(b for b in book_bits if b)
        hierarchy = format_hierarchy(r.get("hierarchy"))
        location = format_location(r.get("page"), r.get("part"))
        tag_bits = []
        if r.get("mazhab"):
            tag_bits.append(f"mazhab: {r['mazhab']}")
        if r.get("book_era"):
            tag_bits.append(f"era: {r['book_era']}")
        if r.get("source_type"):
            tag_bits.append(f"source_type: {r['source_type']}")
        if r.get("score") is not None:
            try:
                tag_bits.append(f"score: {float(r['score']):.3f}")
            except (TypeError, ValueError):
                tag_bits.append(f"score: {r['score']}")

        print(f"{i}. {r.get('title', '(untitled section)')}  [book_id={r.get('book_id')}, toc_id={r.get('toc_id')}]")
        if book_line:
            print(f"   Book: {book_line}")
        if hierarchy:
            print(f"   TOC: {hierarchy}")
        if location:
            print(f"   Location: {location}")
        if tag_bits:
            print(f"   {' | '.join(tag_bits)}")
        if r.get("citation"):
            print(f"   Citation: {r['citation']}")
        if r.get("content_snippet"):
            print(f"   Ibaroh: {r['content_snippet']}")
        print(f"   -> Use `turath.py ibaroh {r.get('book_id')} {r.get('toc_id')}` for the full passage.")
        print()

    if include_ai and resp.get("ai_answer"):
        print("--- AI answer (synthesized; not itself an ibaroh -- trace every claim back to a passage above) ---")
        print(resp["ai_answer"])
        print()

    print(ADAB_REMINDER)


def print_passage(resp: dict[str, Any]) -> None:
    book_bits = [resp.get("book_name"), f"— {resp['author_name']}" if resp.get("author_name") else None]
    book_line = " ".join(b for b in book_bits if b)
    hierarchy = format_hierarchy(resp.get("hierarchy"))
    location = format_location(resp.get("page"), resp.get("part"))
    tag_bits = []
    if resp.get("mazhab"):
        tag_bits.append(f"mazhab: {resp['mazhab']}")
    if resp.get("book_era"):
        tag_bits.append(f"era: {resp['book_era']}")
    if resp.get("source_type"):
        tag_bits.append(f"source_type: {resp['source_type']}")

    print(f"{resp.get('title', '(untitled section)')}  [book_id={resp.get('book_id')}, toc_id={resp.get('toc_id')}]")
    if book_line:
        print(f"Book: {book_line}")
    if hierarchy:
        print(f"TOC: {hierarchy}")
    if location:
        print(f"Location: {location}")
    if tag_bits:
        print(" | ".join(tag_bits))
    print()
    print(resp.get("text", ""))
    print()
    if resp.get("citation"):
        print(f"Citation: {resp['citation']}")
    print()
    print(ADAB_REMINDER)


def cmd_search(args: argparse.Namespace) -> None:
    api_key = require_api_key()
    max_results = args.max if args.max is not None else MAX_RESULTS_DEFAULT
    if not (1 <= max_results <= MAX_RESULTS_CAP):
        eprint(f"--max must be between 1 and {MAX_RESULTS_CAP}.")
        sys.exit(1)
    query = args.query.strip()
    if not query:
        eprint("query must not be empty.")
        sys.exit(1)

    payload = {
        "query": query,
        "max_results": max_results,
        "include_ai": bool(args.include_ai),
        "mutabar_only": bool(args.mutabar_only),
    }
    resp = post_json("/api/v1/search", api_key, payload)
    print_search_results(resp, mutabar_only=bool(args.mutabar_only), include_ai=bool(args.include_ai))


def cmd_ibaroh(args: argparse.Namespace) -> None:
    api_key = require_api_key()
    if args.book_id <= 0 or args.toc_id <= 0:
        eprint("book_id and toc_id must be positive integers.")
        sys.exit(1)
    payload = {"book_id": args.book_id, "toc_id": args.toc_id}
    resp = post_json("/api/v1/passage", api_key, payload)
    print_passage(resp)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="turath.py",
        description="Fetch cited ibaroh (passages) from classical Islamic books via the Sahifah API.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    search_p = sub.add_parser("search", help="Search the corpus for passages relevant to a query.")
    search_p.add_argument("query", help="Free-text research question or fiqh topic.")
    search_p.add_argument("--max", type=int, default=None, help=f"Max results, 1-{MAX_RESULTS_CAP} (default {MAX_RESULTS_DEFAULT}).")
    search_p.add_argument("--mutabar-only", action="store_true", help="Restrict to mu'tabar/authoritative kitab (filtered server-side).")
    search_p.add_argument("--include-ai", action="store_true", help="Also print the upstream AI-synthesized answer.")
    search_p.set_defaults(func=cmd_search)

    ibaroh_p = sub.add_parser("ibaroh", help="Fetch the full passage text + citation for a book_id/toc_id pair.")
    ibaroh_p.add_argument("book_id", type=int, help="Book identifier, as returned by `search`.")
    ibaroh_p.add_argument("toc_id", type=int, help="Table-of-contents (section) identifier, as returned by `search`.")
    ibaroh_p.set_defaults(func=cmd_ibaroh)

    return parser


def main() -> None:
    parser = build_parser()
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
