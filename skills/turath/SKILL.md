---
name: turath
description: Fetch ibaroh (cited passages) from classical Islamic books (kitab turats — fiqh, usul, hadith commentary, etc.) via the Sahifah API for research. Use when the user asks to find, search, quote, or cite a passage from a kitab/classical text, look up a fiqh topic in the turath corpus, or needs a sourced ibaroh for bahtsul masail / academic writing.
---

# turath

Fetches cited passages (*ibaroh*) from the Sahifah corpus of classical
Islamic books, via the Sahifah HTTP API (`https://sahifah.online`), using a
small stdlib-only Python script (`scripts/turath.py`). No network calls are
made until a real search or lookup is requested, and the API key is never
written to disk.

## Before using it

This skill needs a Sahifah researcher API key (`bm_...`) in the environment:

```sh
export SAHIFAH_API_KEY=bm_your_key_here      # bash / zsh
$env:SAHIFAH_API_KEY = "bm_your_key_here"     # PowerShell
```

Optionally override the API base (defaults to `https://sahifah.online`):

```sh
export SAHIFAH_API_BASE=https://sahifah.online
```

If `SAHIFAH_API_KEY` is unset, the script prints a clear message and exits
non-zero — it never silently no-ops or fabricates a result.

## How to use it

1. **Search first** to find candidate passages for a topic or question:

   ```sh
   python scripts/turath.py search "hukum zakat fitrah dengan uang" --max 10
   ```

   Add `--mutabar-only` to restrict results to mu'tabar (authoritative/
   canonical) kitab — the backend drops books curated as non-mu'tabar — and
   `--include-ai` to also print the
   API's synthesized AI answer alongside the raw passages (off by default —
   this skill favors raw cited ibaroh over synthesized text).

   Each result prints its `book_id` and `toc_id`, book/author, table-of-
   contents path, page/juz, madhhab/era if known, relevance score, and a
   short snippet with its citation.

2. **Fetch the full passage** for a result worth quoting at length:

   ```sh
   python scripts/turath.py ibaroh 123 456
   ```

   (using the `book_id` and `toc_id` printed by the search step). This
   prints the full ibaroh text plus its complete citation.

3. **Quote responsibly.** Always present a passage together with its
   citation (book, author, page/juz) exactly as printed by the script —
   never paraphrase a direct quote as if it were the original wording.

## Adab of naql (the ethic of transmission)

Every result this skill prints ends with a reminder: **verify the quotation
against the primary source before relying on it.** This script surfaces
what the Sahifah corpus indexed; it is not a substitute for checking the
actual kitab, especially for anything that will be used in a fatwa,
argument, or published writing. Where the search snippet or full passage
looks ambiguous, truncated, or possibly OCR-garbled, say so rather than
presenting it as certain — and where a ruling is genuinely contested among
the fuqaha, note that plainly instead of picking a side.

## Command reference

```
python scripts/turath.py search "<query>" [--max N] [--mutabar-only] [--include-ai]
python scripts/turath.py ibaroh <book_id> <toc_id>
```

- `--max N` — number of results, 1–50 (default 10).
- `--mutabar-only` — restrict results to mu'tabar/authoritative kitab; the
  backend drops books curated as non-mu'tabar (`is_mutabar = 0`).
- `--include-ai` — also print the API's AI-synthesized answer (clearly
  labeled, separate from the raw passages).

Exit codes: `0` success, `1` on any error (missing key, network error,
non-2xx response, bad arguments). Errors are printed to stderr in plain
language — no stack traces, no secrets.

## Safety / privacy notes

- No telemetry: the script only talks to `SAHIFAH_API_BASE`, nothing else.
- The API key is read from the environment only. It is never printed,
  logged, written to a file, or included in any output.
- Uses only the Python standard library (`urllib`) — nothing to install.
- Works the same on Windows and Linux/macOS.
