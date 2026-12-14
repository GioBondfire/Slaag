"""Spike: candidate extraction for one whole unit in one request.

Usage: python3 -I extract_unit.py --prompt FILE [--profile FILE] OUT_FILE MODEL TRANSCRIPT_JSON [TRANSCRIPT_JSON ...]
  TRANSCRIPT_JSON files are read_pages.py outputs, one per page, given in page order.
Writes OUT_FILE with the input sent, the parsed output, raw text and usage.
Same provider settings as read_pages.py: Anthropic only, no fallbacks, no data collection.
"""

import json
import pathlib
import sys
import time
import urllib.request


def parse_json(text: str):
    if "```" in text:
        inner = text.split("```", 2)[1]
        text = inner[4:] if inner.startswith("json") else inner
    try:
        return json.loads(text[text.index("{") : text.rindex("}") + 1])
    except ValueError:
        return None


def unit_input(paths: list[pathlib.Path]) -> dict:
    pages = []
    for path in paths:
        reading = json.loads(path.read_text(encoding="utf-8"))["output"]
        pages.append(
            {
                "page": reading["printedPageNumber"],
                "blocks": [{"block": i, "kind": b["kind"], "text": b["text"]} for i, b in enumerate(reading["blocks"], start=1)],
            }
        )
    return {"language": "Afrikaans", "pages": pages}


KEY_TERM_BOOST = 1.3  # a key term's importance is the model's salience plus 30%, capped at 100


def tier_for(weight: int) -> str:
    """The prompt's tier bands: core 70-100, supporting 35-69, peripheral 0-34."""
    return "core" if weight >= 70 else "supporting" if weight >= 35 else "peripheral"


def apply_key_term_rule(result: dict) -> None:
    """Tag key terms and boost them, in code rather than by the model (PRD AC-C7).

    A candidate is a key term when any of its sources is a glossary (margin keyword) box. Its
    effective importance is the model's salience raised by 30% (capped at 100), with the tier taken
    from that weight. Being a key term is a tag, so later steps (prep plans) can weigh it
    differently. The model's own proposal is kept as proposedImportance. v5 output only.
    """
    output = result.get("output") or {}
    kinds = {(p["page"], b["block"]): b["kind"] for p in result["input"]["pages"] for b in p["blocks"]}
    for c in output.get("candidates", []):
        if "salience" not in c:
            return
        c["keyTerm"] = any(kinds.get((s["page"], s["block"])) == "margin_keyword_box" for s in c["sources"])
        c["proposedImportance"] = {"tier": c["tier"], "weight": c["salience"]}
        weight = min(100, int(c["salience"] * KEY_TERM_BOOST + 0.5)) if c["keyTerm"] else c["salience"]  # halves round up
        c["importance"] = {"tier": tier_for(weight), "weight": weight}


if __name__ == "__main__" and len(sys.argv) == 3 and sys.argv[1] == "--reapply":
    # Re-apply the key-term rule to a saved result without calling the model again.
    saved = pathlib.Path(sys.argv[2])
    data = json.loads(saved.read_text(encoding="utf-8"))
    apply_key_term_rule(data)
    saved.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    sys.exit(0)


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
    out_file, model, *paths = args
    system = prompt.read_text(encoding="utf-8")
    if profile:
        system += "\n\n" + profile.read_text(encoding="utf-8")
    unit = unit_input([pathlib.Path(p) for p in paths])
    body = {
        "model": model,
        "max_tokens": 64000,
        "temperature": 0,
        "provider": {"order": ["anthropic"], "allow_fallbacks": False, "data_collection": "deny"},
        "usage": {"include": True},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": "Language: Afrikaans. Extract the fact candidates from this unit.\n\n" + json.dumps(unit, ensure_ascii=False, indent=1)},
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
        "seconds": seconds,
        "finish_reason": reply["choices"][0].get("finish_reason"),
        "usage": reply.get("usage"),
        "input": unit,
        "output": parse_json(text),
        "raw": text,
    }
    apply_key_term_rule(result)
    out = pathlib.Path(out_file)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    u = reply.get("usage") or {}
    n = len((result["output"] or {}).get("candidates", []))
    print(f"{model}: {seconds}s, in {u.get('prompt_tokens')} out {u.get('completion_tokens')} tokens, cost ${u.get('cost')}, candidates={n}, finish={result['finish_reason']}")


if __name__ == "__main__":
    main()
