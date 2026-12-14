"""Spike: render an extract_unit.py result as a structured HTML outline.

Usage: python3 -I render_tree.py EXTRACTION_JSON OUT_HTML

Structure shown:
- top level: the unit's own section headings (the nearest heading block before a candidate's first source),
  with glossary (Sleutelwoorde) definitions in a group of their own at the end;
- within a section: facts that are nobody's child, in page and block order;
- under a fact: its `part_of` children in position order, then the candidates that `elaborate` it
  (take-aways marked), each nested the same way;
- `related` links as cross-references both ways, which jump to the other fact.
"""

import html
import json
import pathlib
import sys


def main() -> None:
    src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    r = json.loads(src.read_text(encoding="utf-8"))
    cands = r["output"]["candidates"]
    by_key = {c["key"]: c for c in cands}
    blocks = {(p["page"], b["block"]): b for p in r["input"]["pages"] for b in p["blocks"]}

    # Section of each block: the text of the nearest heading before it (running headers skipped).
    section_of, current = {}, "(before the first heading)"
    for p in r["input"]["pages"]:
        for b in p["blocks"]:
            first = b["text"].split("\n")[0]
            if b["kind"] == "heading" and ":" not in first and "Kwartaal" not in b["text"]:
                current = b["text"].replace("\n", " ")
            section_of[(p["page"], b["block"])] = current

    def first_source(c):
        s = c["sources"][0]
        return (s["page"], s["block"])

    # Parent of each candidate: its first part_of link, else its first elaborates link.
    parent, order = {}, {}
    for c in cands:
        for kind in ("part_of", "elaborates"):
            link = next((l for l in c["links"] if l["type"] == kind and l["targetKey"] in by_key), None)
            if link:
                parent[c["key"]] = (link["targetKey"], kind)
                order[c["key"]] = (0 if kind == "part_of" else 1, link.get("position") or 0, first_source(c))
                break
    # Guard against cycles: a candidate whose parent chain returns to itself becomes a root.
    for k in list(parent):
        seen, cur = {k}, parent[k][0]
        while cur in parent:
            if cur in seen:
                del parent[k]
                break
            seen.add(cur)
            cur = parent[cur][0]
    children = {}
    for k, (p, _) in parent.items():
        children.setdefault(p, []).append(k)
    for v in children.values():
        v.sort(key=lambda k: order[k])

    related = {c["key"]: set() for c in cands}
    for c in cands:
        for l in c["links"]:
            if l["type"] == "related" and l["targetKey"] in by_key:
                related[c["key"]].add(l["targetKey"])
                related[l["targetKey"]].add(c["key"])

    def node(k, via=None):
        c = by_key[k]
        tier = c["importance"]["tier"]
        tags = [f'<span class="t {tier}">{tier} {c["importance"]["weight"]}</span>', f'<span class="ty">{c["factType"].replace("_", " ")}</span>']
        if c.get("basis") == "takeaway":
            tags.append('<span class="ta">take-away</span>')
        if via == "part_of":
            pos = next((l.get("position") for l in c["links"] if l["type"] == "part_of"), None)
            lead = f'<span class="pos">{pos or "•"}</span>'
        elif via == "elaborates":
            lead = '<span class="pos el">↳</span>'
        else:
            lead = ""
        rel = "".join(f'<a class="rel" href="#{t}">↔ {html.escape(by_key[t]["statement"][:70])}…</a>' for t in sorted(related[k], key=lambda t: int(t[1:]) if t[1:].isdigit() else 0))
        srcs = ", ".join(f'p{s["page"]} block {s["block"]} ({blocks[(s["page"], s["block"])]["kind"]})' for s in c["sources"] if (s["page"], s["block"]) in blocks)
        detail = (
            f'<details><summary>details</summary><div class="d">'
            f'<div><b>Paraphrases</b><br>{"<br>".join(html.escape(p) for p in c["paraphrases"])}</div>'
            f'<div><b>Verbatim</b><br><span class="v">{html.escape(c["verbatim"])}</span></div>'
            f'<div><b>Key terms</b> {html.escape(", ".join(c["keyTerms"]))} · <b>Signal</b> {c["signal"]} · <b>Sources</b> {srcs} · <b>Key</b> {k}</div>'
            f"</div></details>"
        )
        kids = "".join(node(ch, parent[ch][1]) for ch in children.get(k, []))
        kids_html = f'<div class="kids">{kids}</div>' if kids else ""
        return f'<div class="n {tier}" id="{k}"><div class="row">{lead}<span class="s">{html.escape(c["statement"])}</span> {"".join(tags)}</div>{rel and f"<div class=rels>{rel}</div>"}{detail}{kids_html}</div>'

    roots = sorted((c for c in cands if c["key"] not in parent), key=first_source)
    sections = {}
    for c in roots:
        # Glossary entries sit in a margin box, so reading order says nothing about their section.
        name = "Key terms (Sleutelwoorde) and what hangs off them" if c["signal"] == "margin_keyword" else section_of.get(first_source(c), "?")
        sections.setdefault(name, []).append(c["key"])
    section_order = sorted(sections, key=lambda s: (s.startswith("Key terms"), min(first_source(by_key[k]) for k in sections[s])))

    counts = {t: sum(1 for c in cands if c["importance"]["tier"] == t) for t in ("core", "supporting", "peripheral")}
    takeaways = sum(1 for c in cands if c.get("basis") == "takeaway")
    u = r.get("usage") or {}
    body = "".join(f'<section><h2>{html.escape(s)}</h2>{"".join(node(k) for k in sections[s])}</section>' for s in section_order)
    doc = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Fact candidates: structure</title><style>
body{{font-family:system-ui,sans-serif;margin:20px auto;max-width:1000px;background:#f6f6f4;color:#222;font-size:14px}}
h1{{font-size:20px}} h2{{font-size:16px;margin:26px 0 8px;padding:6px 10px;background:#e3e8ef;border-radius:6px}}
.n{{margin:6px 0;padding:6px 10px;background:#fff;border:1px solid #ddd;border-left:5px solid #ccc;border-radius:6px}}
.n.core{{border-left-color:#2f6fb3}} .n.supporting{{border-left-color:#9dbbe0}} .n.peripheral{{border-left-color:#ddd}}
.kids{{margin-left:22px;border-left:2px dotted #c9d3e0;padding-left:8px}}
.row{{display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}} .s{{flex:1 1 400px}}
.t,.ty,.ta{{font-size:11px;border-radius:3px;padding:1px 5px;white-space:nowrap}} .t.core{{background:#2f6fb3;color:#fff}} .t.supporting{{background:#dbe7f5}} .t.peripheral{{background:#eee;color:#666}}
.ty{{background:#f1f1f1;color:#555}} .ta{{background:#fff1c9;color:#6b5200}}
.pos{{font-size:12px;color:#2f6fb3;min-width:18px;font-weight:600}} .pos.el{{color:#999}}
.rels{{margin:3px 0 0 0}} .rel{{display:inline-block;font-size:11px;color:#2f6fb3;margin-right:10px;text-decoration:none}}
details{{margin-top:3px}} summary{{font-size:11px;color:#888;cursor:pointer}} .d{{font-size:12px;color:#444;display:grid;gap:6px;padding:6px 0}} .v{{font-family:Georgia,serif}}
.legend span{{margin-right:12px}} :target{{outline:2px solid #f0b400}}
</style></head><body>
<h1>Fact candidates: structure</h1>
<p>{len(cands)} candidates: {counts["core"]} core, {counts["supporting"]} supporting, {counts["peripheral"]} peripheral; {takeaways} take-aways. {r["model"]}, {r["seconds"]} s, ${u.get("cost", 0):.3f}.</p>
<p class="legend"><span><b>1, 2, 3</b> part of the fact above, in order</span><span><b>↳</b> elaborates the fact above</span><span><b>↔</b> related fact (click to jump)</span><span>left edge: dark = core, light = supporting, grey = peripheral</span></p>
{body}</body></html>"""
    out.write_text(doc, encoding="utf-8")


if __name__ == "__main__":
    main()
