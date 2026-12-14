"""Spike: page reading for a whole section in one request, with the section as one PDF attachment.

Usage: python3 -I read_section.py --prompt FILE [--profile FILE] OUT_FILE MODEL SECTION_PDF
Writes OUT_FILE with the parsed output ({"pages": [<page_reading>, ...]}), raw text and usage.
Same provider settings as read_pages.py: Anthropic only, no fallbacks, no data collection.
"""

import base64
import json
import pathlib
import sys
import time
import urllib.request

SCHEMA_NOTE = """The `page_reading` schema, for one page:
{
  "printedPageNumber": number | null,
  "blocks": [{ "kind": "heading" | "margin_keyword_box" | "body" | "summary_box" | "caption" | "example_or_enrichment" | "activity" | "diagram",
               "text": string,
               "region": { "x": number, "y": number, "width": number, "height": number } }],
  "quality": { "legibility": number, "issues": [{ "kind": "blur" | "skew" | "glare" | "cut_off", "severe": boolean }] },
  "exhibits": [{ "type": "diagram" | "table" | "chart_or_graph" | "map" | "photo" | "illustration" | "timeline" | "other",
                 "caption": string,
                 "region": { "x": number, "y": number, "width": number, "height": number } }]
}
Regions are fractions (0–1) of the page width and height, measured from the top left."""

SECTION_NOTE = """## Several pages in one request
The attached PDF holds several consecutive pages. Read every page separately, exactly as you would read one page, and return
{ "pages": [ <page_reading for PDF page 1>, <page_reading for PDF page 2>, ... ] }
with one entry per PDF page, in PDF order. Never move text between pages, and keep each page's regions relative to that page."""


def parse_json(text: str):
    if "```" in text:
        inner = text.split("```", 2)[1]
        text = inner[4:] if inner.startswith("json") else inner
    try:
        return json.loads(text[text.index("{") : text.rindex("}") + 1])
    except ValueError:
        return None


def main() -> None:
    args = sys.argv[1:]
    prompt = profile = None
    while args and args[0].startswith("--"):
        flag, value, args = args[0], pathlib.Path(args[1]), args[2:]
        if flag == "--prompt":
            prompt = value
        elif flag == "--profile":
            profile = value
        else:
            sys.exit(f"unknown option {flag}")
    out_file, model, pdf = pathlib.Path(args[0]), args[1], pathlib.Path(args[2])
    system = prompt.read_text(encoding="utf-8") + "\n\n" + SCHEMA_NOTE + "\n\n" + SECTION_NOTE
    if profile:
        system += "\n\n" + profile.read_text(encoding="utf-8")
    body = {
        "model": model,
        "max_tokens": 32000,
        "temperature": 0,
        "provider": {"order": ["anthropic"], "allow_fallbacks": False, "data_collection": "deny"},
        "plugins": [{"id": "file-parser", "pdf": {"engine": "native"}}],
        "usage": {"include": True},
        "messages": [
            {"role": "system", "content": system},
            {
                "role": "user",
                "content": [
                    {"type": "file", "file": {"filename": pdf.name, "file_data": "data:application/pdf;base64," + base64.b64encode(pdf.read_bytes()).decode()}},
                    {"type": "text", "text": "Language: Afrikaans. Read every page of this section."},
                ],
            },
        ],
    }
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer sk-or-dummy"},
    )
    started = time.time()
    with urllib.request.urlopen(req, timeout=900) as resp:
        reply = json.load(resp)
    seconds = round(time.time() - started, 1)
    text = reply["choices"][0]["message"]["content"] or ""
    result = {
        "model": model,
        "provider": reply.get("provider"),
        "pdf": pdf.name,
        "seconds": seconds,
        "finish_reason": reply["choices"][0].get("finish_reason"),
        "usage": reply.get("usage"),
        "output": parse_json(text),
        "raw": text,
    }
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    u = reply.get("usage") or {}
    pages = len((result["output"] or {}).get("pages", []))
    print(f"{model} {pdf.name}: {seconds}s, in {u.get('prompt_tokens')} out {u.get('completion_tokens')} tokens, cost ${u.get('cost')}, pages={pages}, finish={result['finish_reason']}")


if __name__ == "__main__":
    main()
