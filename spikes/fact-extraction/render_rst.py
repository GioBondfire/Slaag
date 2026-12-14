"""Spike: render a v5 extraction (semantic analysis with an RST tree) as an HTML outline.

Usage: python3 -I render_rst.py EXTRACTION_JSON OUT_HTML

Shows the unit theme, then each section with its central claim as the root and the rhetorical
structure below it: every satellite labelled with its relation to its nucleus, list and sequence
members numbered, take-aways and key terms tagged, salience and effective importance on each
proposition, and relations outside the tree (contradicts, qualifies, contrast, related) as links.
"""

import html
import json
import pathlib
import sys

RELATION_LABEL = {
    "elaboration": "elaborates",
    "explanation": "explains why/how",
    "cause": "causes",
    "result": "results from",
    "condition": "only if",
    "qualification": "qualifies",
    "example": "example of",
    "evidence": "evidence for",
    "background": "background to",
    "purpose": "purpose of",
}


def main() -> None:
    src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    r = json.loads(src.read_text(encoding="utf-8"))
    o = r["output"]
    cands = o["candidates"]
    by_key = {c["key"]: c for c in cands}
    blocks = {(p["page"], b["block"]): b for p in r["input"]["pages"] for b in p["blocks"]}

    def parent_of(c):
        p = c.get("parent") or None
        return p if p and p.get("key") in by_key and p.get("key") != c["key"] else None

    # Break cycles: walk up; if a candidate's chain returns to itself, treat it as a root.
    roots_forced = set()
    for c in cands:
        seen, cur = {c["key"]}, parent_of(c)
        while cur:
            if cur["key"] in seen:
                roots_forced.add(c["key"])
                break
            seen.add(cur["key"])
            cur = parent_of(by_key[cur["key"]])
    children = {}
    for c in cands:
        p = parent_of(c)
        if p and c["key"] not in roots_forced:
            children.setdefault(p["key"], []).append(c["key"])

    def child_order(k):
        c = by_key[k]
        p = parent_of(c)
        multi = p["relation"] in ("list", "sequence")
        s = c["sources"][0] if c["sources"] else {"page": 0, "block": 0}
        return (0 if multi else 1, p.get("position") or 0, s["page"], s["block"])

    for v in children.values():
        v.sort(key=child_order)

    outside = {c["key"]: [] for c in cands}
    for c in cands:
        for rel in c.get("relations") or []:
            t = rel.get("targetKey")
            if t in by_key and t != c["key"]:
                outside[c["key"]].append((rel["type"], t, "→"))
                outside[t].append((rel["type"], c["key"], "←"))

    def node(k, depth=0):
        c = by_key[k]
        imp = c.get("importance") or {"tier": c["tier"], "weight": c["salience"]}
        p = parent_of(c) if k not in roots_forced else None
        if p and p["relation"] in ("list", "sequence"):
            lead = f'<span class="lead">{p.get("position") or "•"}</span>'
        elif p:
            lead = f'<span class="rel">{RELATION_LABEL.get(p["relation"], p["relation"])}</span>'
        else:
            lead = ""
        tags = [f'<span class="t {imp["tier"]}" title="effective importance">{imp["tier"]} {imp["weight"]}</span>']
        if c.get("keyTerm"):
            tags.append(f'<span class="kt" title="model proposed {c["proposedImportance"]["tier"]} {c["proposedImportance"]["weight"]}">key term</span>')
        if c.get("basis") == "takeaway":
            tags.append('<span class="ta">take-away</span>')
        tags.append(f'<span class="ty">{c["factType"].replace("_", " ")}</span>')
        tags.append(f'<span class="ro">{c["role"]}</span>')
        other = "".join(
            f'<a class="ox {t}" href="#{tk}">{arrow} {t}: {html.escape(by_key[tk]["statement"][:60])}…</a>' for t, tk, arrow in outside[k]
        )
        srcs = ", ".join(f'p{s["page"]} block {s["block"]} ({blocks[(s["page"], s["block"])]["kind"]})' for s in c["sources"] if (s["page"], s["block"]) in blocks)
        detail = (
            f'<details><summary>details</summary><div class="d">'
            f'<div><b>Salience</b> {c["salience"]}: {html.escape(c.get("rationale", ""))}</div>'
            f'<div><b>Paraphrases</b><br>{"<br>".join(html.escape(x) for x in c["paraphrases"])}</div>'
            f'<div><b>Verbatim</b><br><span class="v">{html.escape(c["verbatim"])}</span></div>'
            f'<div><b>Key terms</b> {html.escape(", ".join(c["keyTerms"]))} · <b>Signal</b> {c["signal"]} · <b>Sources</b> {srcs} · <b>Key</b> {k}</div>'
            f"</div></details>"
        )
        kids = "".join(node(ch, depth + 1) for ch in children.get(k, []))
        return (
            f'<div class="n {imp["tier"]}" id="{k}"><div class="row">{lead}<span class="s">{html.escape(c["statement"])}</span>{"".join(tags)}</div>'
            f'{other and f"<div class=others>{other}</div>"}{detail}{kids and f"<div class=kids>{kids}</div>"}</div>'
        )

    roots = [c["key"] for c in cands if not parent_of(c) or c["key"] in roots_forced]
    section_titles = [s["title"] for s in o.get("sections", [])]
    central = {s["title"]: s.get("centralClaimKey") for s in o.get("sections", [])}
    grouped = {}
    for k in roots:
        sec = by_key[k].get("section")
        grouped.setdefault(sec if sec in section_titles else "(no section)", []).append(k)
    order = section_titles + [s for s in grouped if s not in section_titles]
    body = ""
    for sec in order:
        ks = grouped.get(sec, [])
        if not ks:
            continue
        ks.sort(key=lambda k: (k != central.get(sec), -by_key[k]["salience"]))
        body += f'<section><h2>{html.escape(sec)}</h2>{"".join(node(k) for k in ks)}</section>'

    tiers = {}
    for c in cands:
        t = (c.get("importance") or {"tier": c["tier"]})["tier"]
        tiers[t] = tiers.get(t, 0) + 1
    rels = {}
    for c in cands:
        p = parent_of(c)
        if p:
            rels[p["relation"]] = rels.get(p["relation"], 0) + 1
    u = r.get("usage") or {}
    doc = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Unit analysis: rhetorical structure</title><style>
body{{font-family:system-ui,sans-serif;margin:20px auto;max-width:1040px;background:#f6f6f4;color:#222;font-size:14px}}
h1{{font-size:20px}} h2{{font-size:16px;margin:26px 0 8px;padding:6px 10px;background:#e3e8ef;border-radius:6px}}
.theme{{background:#fff;border:2px solid #2f6fb3;border-radius:8px;padding:10px 14px;font-size:15px}}
.n{{margin:5px 0;padding:5px 10px;background:#fff;border:1px solid #ddd;border-left:5px solid #ccc;border-radius:6px}}
.n.core{{border-left-color:#2f6fb3}} .n.supporting{{border-left-color:#9dbbe0}} .n.peripheral{{border-left-color:#ddd}}
.kids{{margin-left:20px;border-left:2px dotted #c9d3e0;padding-left:8px}}
.row{{display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}} .s{{flex:1 1 380px}}
.lead{{font-weight:600;color:#2f6fb3;min-width:16px}} .rel{{font-size:11px;color:#fff;background:#7a8696;border-radius:3px;padding:1px 5px;white-space:nowrap}}
.t,.ty,.ta,.kt,.ro{{font-size:11px;border-radius:3px;padding:1px 5px;white-space:nowrap}}
.t.core{{background:#2f6fb3;color:#fff}} .t.supporting{{background:#dbe7f5}} .t.peripheral{{background:#eee;color:#666}}
.kt{{background:#e9d8ff;color:#4b2a80}} .ta{{background:#fff1c9;color:#6b5200}} .ty,.ro{{background:#f1f1f1;color:#555}}
.others{{margin-top:2px}} .ox{{display:inline-block;font-size:11px;margin-right:10px;text-decoration:none;color:#2f6fb3}} .ox.contradicts{{color:#a33}}
details{{margin-top:2px}} summary{{font-size:11px;color:#888;cursor:pointer}} .d{{font-size:12px;color:#444;display:grid;gap:6px;padding:6px 0}} .v{{font-family:Georgia,serif}}
:target{{outline:2px solid #f0b400}} .legend{{font-size:12px;color:#555}}
</style></head><body>
<h1>Unit analysis: rhetorical structure</h1>
<p>{len(cands)} propositions · effective tiers {", ".join(f"{k} {v}" for k, v in sorted(tiers.items()))} · {sum(1 for c in cands if c.get("keyTerm"))} key terms · {sum(1 for c in cands if c.get("basis") == "takeaway")} take-aways · satellite relations: {", ".join(f"{k} {v}" for k, v in sorted(rels.items(), key=lambda x: -x[1]))} · {r["model"]}, {r["seconds"]} s, ${u.get("cost", 0):.3f}</p>
<p class="legend">Each section starts with its central claim. Grey labels say how a satellite serves the proposition above it; numbers are members of a list or sequence. Badge: effective importance (key terms boosted by rule; hover "key term" for the model's own proposal).</p>
<div class="theme"><b>Theme:</b> {html.escape(o.get("theme", ""))}</div>
{body}</body></html>"""
    out.write_text(doc, encoding="utf-8")


if __name__ == "__main__":
    main()
