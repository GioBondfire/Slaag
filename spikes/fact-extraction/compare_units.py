"""Spike: compare two v5 extractions of the same unit (A is the reference).

Usage: python3 -I compare_units.py A_JSON B_JSON OUT_HTML

Pairs each B proposition with its most similar A proposition (word overlap of the statements,
at least 0.5), then reports coverage both ways, salience and tier agreement on the pairs, whether
paired propositions sit under paired parents with the same relation, structural validity, and the
propositions found by only one side.
"""

import html
import json
import pathlib
import re
import sys
from collections import Counter

THRESHOLD = 0.5


def words(text: str) -> set[str]:
    return set(re.findall(r"[\wêëéèïîôöûüáà'-]+", text.lower()))


def similarity(a: str, b: str) -> float:
    wa, wb = words(a), words(b)
    return len(wa & wb) / max(1, len(wa | wb))


def load(path: str) -> dict:
    return json.loads(pathlib.Path(path).read_text(encoding="utf-8"))


def checks(r: dict) -> dict:
    o = r["output"]
    c = o["candidates"]
    keys = {x["key"] for x in c}
    blocks = {(p["page"], b["block"]): b["text"].replace("**", "") for p in r["input"]["pages"] for b in p["blocks"]}
    verbatim_bad = [x["key"] for x in c if not any(x["verbatim"].replace("**", "") in t for t in blocks.values())]
    source_bad = [x["key"] for x in c if any((s["page"], s["block"]) not in blocks for s in x["sources"])]
    parent_bad = [x["key"] for x in c if x.get("parent") and x["parent"].get("key") not in keys]
    rel_bad = [x["key"] for x in c for rr in x.get("relations") or [] if rr.get("targetKey") not in keys]
    cycles = []
    by = {x["key"]: x for x in c}
    for x in c:
        seen, cur = {x["key"]}, (x.get("parent") or {}).get("key")
        while cur in by:
            if cur in seen:
                cycles.append(x["key"])
                break
            seen.add(cur)
            cur = (by[cur].get("parent") or {}).get("key")
    u = r.get("usage") or {}
    return {
        "propositions": len(c),
        "sections": len(o.get("sections", [])),
        "key terms": sum(1 for x in c if x.get("keyTerm")),
        "take-aways": sum(1 for x in c if x.get("basis") == "takeaway"),
        "tiers (after key-term rule)": dict(Counter(x["importance"]["tier"] for x in c)),
        "satellite relations": dict(Counter((x.get("parent") or {}).get("relation") for x in c if x.get("parent"))),
        "relations outside the tree": dict(Counter(rr["type"] for x in c for rr in x.get("relations") or [])),
        "verbatim not in transcript": verbatim_bad,
        "unknown sources": source_bad,
        "unknown parents": parent_bad,
        "unknown relation targets": rel_bad,
        "cycles": cycles,
        "output tokens": u.get("completion_tokens"),
        "reasoning tokens": (u.get("completion_tokens_details") or {}).get("reasoning_tokens"),
        "seconds": r.get("seconds"),
        "cost $": round(u.get("cost", 0), 4),
    }


def main() -> None:
    a, b, out = load(sys.argv[1]), load(sys.argv[2]), pathlib.Path(sys.argv[3])
    ac, bc = a["output"]["candidates"], b["output"]["candidates"]
    a_by, b_by = {x["key"]: x for x in ac}, {x["key"]: x for x in bc}

    # Greedy one-to-one pairing, best similarity first.
    scored = sorted(((similarity(x["statement"], y["statement"]), x["key"], y["key"]) for x in ac for y in bc), reverse=True)
    pair_ab, pair_ba = {}, {}
    for s, ka, kb in scored:
        if s < THRESHOLD:
            break
        if ka not in pair_ab and kb not in pair_ba:
            pair_ab[ka], pair_ba[kb] = (kb, s), (ka, s)

    pairs = [(a_by[ka], b_by[kb], s) for ka, (kb, s) in pair_ab.items()]
    sal_diff = [abs(x["salience"] - y["salience"]) for x, y, _ in pairs]
    tier_same = sum(1 for x, y, _ in pairs if x["importance"]["tier"] == y["importance"]["tier"])
    same_parent = same_rel = with_parent = 0
    for x, y, _ in pairs:
        px, py = x.get("parent") or {}, y.get("parent") or {}
        if not px and not py:
            same_parent += 1
            same_rel += 1
            with_parent += 1
            continue
        if px and py:
            with_parent += 1
            if pair_ab.get(px.get("key"), (None,))[0] == py.get("key"):
                same_parent += 1
                if px.get("relation") == py.get("relation"):
                    same_rel += 1
        else:
            with_parent += 1
    only_a = [x for x in ac if x["key"] not in pair_ab]
    only_b = [y for y in bc if y["key"] not in pair_ba]
    ca, cb = checks(a), checks(b)
    big = sorted(pairs, key=lambda p: -abs(p[0]["salience"] - p[1]["salience"]))[:10]

    def row(label, va, vb):
        return f"<tr><th>{html.escape(label)}</th><td>{html.escape(str(va))}</td><td>{html.escape(str(vb))}</td></tr>"

    def li(x):
        tag = " (take-away)" if x.get("basis") == "takeaway" else ""
        kt = " [key term]" if x.get("keyTerm") else ""
        return f'<li><b>{x["importance"]["tier"]} {x["importance"]["weight"]}</b>{kt}{tag}: {html.escape(x["statement"])}</li>'

    summary = {
        "Paired propositions (similar statement)": len(pairs),
        f"Reference propositions with no match": len(only_a),
        f"Compared-model propositions with no match": len(only_b),
        "Mean salience difference on pairs": round(sum(sal_diff) / max(1, len(sal_diff)), 1),
        "Pairs within 10 points of salience": sum(1 for d in sal_diff if d <= 10),
        "Pairs in the same tier": tier_same,
        "Pairs under the paired parent (or both roots)": f"{same_parent} of {with_parent}",
        "… and with the same relation": same_rel,
    }
    doc = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Extraction comparison</title><style>
body{{font-family:system-ui,sans-serif;margin:20px auto;max-width:1040px;background:#f6f6f4;color:#222;font-size:14px}}
table{{border-collapse:collapse;background:#fff;margin:8px 0 18px}} th,td{{border:1px solid #ddd;padding:5px 8px;text-align:left;vertical-align:top}} th{{background:#f0f0f0;font-weight:600}}
h2{{font-size:16px;margin-top:26px}} li{{margin:3px 0}} .t{{background:#fff;border:1px solid #ddd;border-radius:6px;padding:8px 12px;margin:6px 0}}
</style></head><body>
<h1>Extraction comparison: {html.escape(a["model"])} (reference) vs {html.escape(b["model"])}</h1>
<h2>Theme</h2>
<div class="t"><b>Reference:</b> {html.escape(a["output"].get("theme", ""))}</div>
<div class="t"><b>Compared:</b> {html.escape(b["output"].get("theme", ""))}</div>
<h2>Sections and central claims</h2>
<table><tr><th>Reference</th><th>Compared</th></tr>
<tr><td>{"<br>".join(html.escape(s["title"] + " → " + a_by.get(s.get("centralClaimKey"), {}).get("statement", "?")) for s in a["output"].get("sections", []))}</td>
<td>{"<br>".join(html.escape(s["title"] + " → " + b_by.get(s.get("centralClaimKey"), {}).get("statement", "?")) for s in b["output"].get("sections", []))}</td></tr></table>
<h2>Overall</h2>
<table><tr><th></th><th>Reference</th><th>Compared</th></tr>{"".join(row(k, ca[k], cb[k]) for k in ca)}</table>
<h2>Agreement</h2>
<table>{"".join(f"<tr><th>{html.escape(k)}</th><td>{v}</td></tr>" for k, v in summary.items())}</table>
<h2>Biggest salience differences on paired propositions</h2>
<table><tr><th>Statement (reference)</th><th>Reference</th><th>Compared</th></tr>{"".join(f'<tr><td>{html.escape(x["statement"])}</td><td>{x["salience"]}</td><td>{y["salience"]}</td></tr>' for x, y, _ in big)}</table>
<h2>Only in the reference ({len(only_a)})</h2><ul>{"".join(li(x) for x in only_a)}</ul>
<h2>Only in the compared model ({len(only_b)})</h2><ul>{"".join(li(y) for y in only_b)}</ul>
</body></html>"""
    out.write_text(doc, encoding="utf-8")
    print(json.dumps({"summary": summary, "reference": ca, "compared": cb}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
