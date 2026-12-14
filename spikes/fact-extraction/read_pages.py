"""Spike: run the pipeline's page-reading prompt (v1) on page images through OpenRouter.

Usage: python3 -I read_pages.py [--prompt FILE] [--profile FILE] OUT_DIR MODEL IMAGE [IMAGE ...]
  MODEL is an OpenRouter id, e.g. anthropic/claude-opus-5.5.
  --prompt defaults to the pipeline's page-reading.v1.md; --profile appends a textbook profile.
Writes OUT_DIR/<model-short>/<image-stem>.json with the parsed output, raw text and usage.

The provider is pinned to Anthropic with no fallbacks, and providers that collect data are refused.
The API key is injected by the session's network proxy; the dummy value here is replaced.
"""

import base64
import json
import pathlib
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

REPO = pathlib.Path(__file__).resolve().parents[2]
PROMPT = REPO / "packages/core/src/content/adapters/outbound/content-ai/anthropic/prompts/page-reading.v1.md"

# The v1 prompt names the `page_reading` schema without spelling it out; the adapter that would
# attach it is not written yet. This mirrors the TypeScript task types (ports/content-ai.ts).
SCHEMA_NOTE = """The `page_reading` schema:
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


def parse_json(text: str):
    if "```" in text:
        inner = text.split("```", 2)[1]
        text = inner[4:] if inner.startswith("json") else inner
    try:
        return json.loads(text[text.index("{") : text.rindex("}") + 1])
    except ValueError:
        return None


def read_page(model: str, image: pathlib.Path, out_dir: pathlib.Path, prompt: pathlib.Path, profile: pathlib.Path | None) -> str:
    system = prompt.read_text(encoding="utf-8") + "\n\n" + SCHEMA_NOTE
    if profile:
        system += "\n\n" + profile.read_text(encoding="utf-8")
    data_url = "data:image/jpeg;base64," + base64.b64encode(image.read_bytes()).decode()
    body = {
        "model": model,
        "max_tokens": 16000,
        "temperature": 0,
        "provider": {"order": ["anthropic"], "allow_fallbacks": False, "data_collection": "deny"},
        "usage": {"include": True},
        "messages": [
            {"role": "system", "content": system},
            {
                "role": "user",
                "content": [
                    {"type": "image_url", "image_url": {"url": data_url}},
                    {"type": "text", "text": "Language: Afrikaans. Read this page."},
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
    with urllib.request.urlopen(req, timeout=600) as resp:
        reply = json.load(resp)
    seconds = round(time.time() - started, 1)
    text = reply["choices"][0]["message"]["content"] or ""
    result = {
        "model": model,
        "provider": reply.get("provider"),
        "image": image.name,
        "seconds": seconds,
        "finish_reason": reply["choices"][0].get("finish_reason"),
        "usage": reply.get("usage"),
        "output": parse_json(text),
        "raw": text,
    }
    target = out_dir / model.split("/")[-1] / (image.stem + ".json")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    u = reply.get("usage") or {}
    return f"{model} {image.name}: {seconds}s, in {u.get('prompt_tokens')} out {u.get('completion_tokens')} tokens, cost ${u.get('cost')}, parsed={result['output'] is not None}"


def main() -> None:
    args = sys.argv[1:]
    prompt, profile = PROMPT, None
    while args and args[0].startswith("--"):
        flag, value, args = args[0], pathlib.Path(args[1]), args[2:]
        if flag == "--prompt":
            prompt = value
        elif flag == "--profile":
            profile = value
        else:
            sys.exit(f"unknown option {flag}")
    out_dir, model, *images = args
    with ThreadPoolExecutor(max_workers=4) as pool:
        for line in pool.map(lambda p: read_page(model, pathlib.Path(p), pathlib.Path(out_dir), prompt, profile), images):
            print(line, flush=True)


if __name__ == "__main__":
    main()
