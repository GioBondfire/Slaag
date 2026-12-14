// The kitchen sink in code: every @slaag/ui component in every state, in the same numbered sections as
// the design canvas (Public Facing › Kitchen sink UI). Compare the two side by side whenever either changes.
// apps/web mounts this at /kitchen-sink in development only; `pnpm --filter @slaag/ui kitchen-sink` runs it alone.
import { useState, type ReactNode } from "react";
import {
  Alert, AnswerChoice, ArrowRightIcon, Button, ChildSummaryCard, CreditsCounter, DataTable, FeedbackPanel, Logo, PageHeader, PlusIcon,
  ProgressBar, ReadinessPill, SegmentedControl, SubjectChip, Tag, Text, TextField, Toast, TopBar, TopBarLink,
} from "../src";
import classes from "./KitchenSink.module.css";

const CANVAS = "https://claude.ai/artifact/WaWrEGrcdCzBe9NqiDhK9G#page-ce0872714a29";

function Section({ id, num, title, note, children }: { id: string; num: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`h-${id}`} className={classes.section}>
      <div className={classes.sectionHead}>
        <span className={classes.num}>{num}</span>
        <h2 id={`h-${id}`} className={classes.h2}>{title}</h2>
        {note && <p className={classes.note}>{note}</p>}
      </div>
      {children}
    </section>
  );
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className={classes.panel}>
    <div className={classes.eyebrow}>{title}</div>
    {children}
  </div>
);

const Specimen = ({ caption, children }: { caption: string; children: ReactNode }) => (
  <div className={classes.specimen}>
    {children}
    <code className={classes.caption}>{caption}</code>
  </div>
);

/** Canvas specimens with no component yet: build them in @slaag/ui before a screen needs them. */
const NotYet = ({ items }: { items: string }) => <p className={classes.missing}>Not in @slaag/ui yet: {items}.</p>;

const SECTIONS: [string, string][] = [
  ["foundations", "Foundations"], ["buttons", "Buttons"], ["forms", "Form controls"], ["answers", "Answers & feedback"],
  ["badges", "Badges & rewards"], ["progress", "Progress"], ["cards", "Cards & lists"], ["alerts", "Alerts"],
  ["navigation", "Navigation"], ["overlays", "Overlays"], ["data", "Tables"], ["brand", "Brand assets & icons"],
];

export function KitchenSink() {
  const [picked, setPicked] = useState<string | null>(null);
  const choices = [{ id: "c", letter: "A", label: "12 uur" }, { id: "a", letter: "B", label: "24 uur" }, { id: "d", letter: "C", label: "28 dae" }, { id: "b", letter: "D", label: "365 dae" }];
  const [period, setPeriod] = useState<"week" | "month" | "quarter">("week");
  const stateOf = (id: string) => (picked === null ? "idle" : id === "a" ? "correct" : id === picked ? "notYet" : "dimmed");

  return (
    <div className={classes.page}>
      <header className={classes.header}>
        <div className={classes.inner}>
          <h1 className={classes.h1}>Kitchen sink · code</h1>
          <p className={classes.lead}>
            Every @slaag/ui component, in the sections of the <a href={CANVAS}>design kitchen sink</a>. Values come from
            packages/brands/slaag.json through the generated CSS variables and Mantine theme.
          </p>
          <nav aria-label="Sections" className={classes.nav}>
            {SECTIONS.map(([id, name]) => <a key={id} href={`#${id}`}>{name}</a>)}
          </nav>
        </div>
      </header>

      <main className={classes.main}>
        <Section id="foundations" num="01" title="Foundations" note="CSS variables from packages/brands/dist/slaag.css">
          <Panel title="Page header & text (parent register)">
            <PageHeader title="Omskakelfoute" description="Oplaaie wat nie in bladsybeelde omgeskakel kon word nie."
              actions={<Button register="parent" variant="secondary">Laai weer</Button>} />
            <div className={classes.row}>
              <Specimen caption="Text · default"><Text>Bron hervat.</Text></Specimen>
              <Specimen caption="muted · small"><Text tone="muted" size="small">Die stelsel probeer self weer.</Text></Specimen>
              <Specimen caption="accent · doubts"><Text tone="accent" size="small">Bladsy 12 is dalk onleesbaar</Text></Specimen>
              <Specimen caption="mono · ids"><Text mono size="small">upl_7f3a9c</Text></Specimen>
            </div>
          </Panel>
          <NotYet items="a token gallery (the canvas section is the reference; the values are in the generated CSS)" />
        </Section>

        <Section id="buttons" num="02" title="Buttons" note="Child: pill, tactile edge, 56–64 px. Parent: 10 px radius, flat, 44–52 px.">
          <Panel title="Child · variants">
            <div className={classes.row}>
              <Specimen caption="primary · lg 64"><Button register="child" size="lg" rightSection={<ArrowRightIcon size={22} />}>Volgende</Button></Specimen>
              <Specimen caption="primary · md 56"><Button register="child">Begin sessie</Button></Specimen>
              <Specimen caption="signature"><Button register="child" variant="signature">Kyk wat jy gewen het</Button></Specimen>
              <Specimen caption="secondary"><Button register="child" variant="secondary">Wys my weer</Button></Specimen>
              <Specimen caption="spark"><Button register="child" variant="spark">Speel weer</Button></Specimen>
              <Specimen caption="ghost"><Button register="child" variant="ghost">Stop vir nou</Button></Specimen>
              <Specimen caption="disabled"><Button register="child" disabled>Kontroleer</Button></Specimen>
            </div>
          </Panel>
          <Panel title="Parent · variants">
            <div className={classes.row}>
              <Specimen caption="primary · lg 52"><Button register="parent" size="lg">Skep rekening</Button></Specimen>
              <Specimen caption="primary · md 44"><Button register="parent">Stoor</Button></Specimen>
              <Specimen caption="secondary"><Button register="parent" variant="secondary">Kanselleer</Button></Specimen>
              <Specimen caption="tonal · with icon"><Button register="parent" variant="tonal" leftSection={<PlusIcon size={18} />}>Voeg toets by</Button></Specimen>
              <Specimen caption="tertiary"><Button register="parent" variant="tertiary">Wys alles</Button></Specimen>
              <Specimen caption="danger"><Button register="parent" variant="danger">Kanselleer intekening</Button></Specimen>
              <Specimen caption="signature · offer"><Button register="parent" variant="signature">Begin gratis</Button></Specimen>
              <Specimen caption="loading"><Button register="parent" loading>Stoor…</Button></Specimen>
              <Specimen caption="disabled"><Button register="parent" disabled>Stoor punt</Button></Specimen>
            </div>
          </Panel>
          <p className={classes.note}>Hover, press and focus: use the mouse and Tab key here; the canvas draws them as separate specimens.</p>
        </Section>

        <Section id="forms" num="03" title="Form controls" note="Always a visible label. Errors say what to do next.">
          <div className={classes.grid}>
            <Panel title="Parent · text fields">
              <TextField register="parent" label="Jou naam" placeholder="bv. Marelize" />
              <TextField register="parent" label="Selfoonnommer" defaultValue="082 123" error="Tik al tien syfers in, bv. 082 123 4567." />
              <TextField register="parent" label="Skool" defaultValue="Laerskool Oranjerivier" disabled />
            </Panel>
            <Panel title="Child · typed answer">
              <TextField register="child" label="Jou antwoord" placeholder="Tik hier…" />
            </Panel>
            <Panel title="Parent · choices">
              <Specimen caption="SegmentedControl · views and filters">
                <SegmentedControl label="Wys" value={period} onChange={setPeriod}
                  options={[{ value: "week", label: "Week" }, { value: "month", label: "Maand" }, { value: "quarter", label: "Kwartaal" }]} />
              </Specimen>
            </Panel>
          </div>
          <NotYet items="select, search, password, textarea, checkbox, radio, switch, marked (partial) answer field" />
        </Section>

        <Section id="answers" num="04" title="Answer choices & feedback" note="Correct is lime, almost is orange, not yet is neutral. Never red.">
          <Panel title="Multiple choice · click an answer (then reset)">
            <div className={classes.grid}>
              {choices.map((c) => (
                <AnswerChoice key={c.id} letter={c.letter} state={stateOf(c.id)} stateLabel={stateOf(c.id) === "correct" ? "reg" : "nog nie"}
                  onClick={() => setPicked(c.id)}>{c.label}</AnswerChoice>
              ))}
            </div>
            <div><Button register="parent" variant="tertiary" onClick={() => setPicked(null)}>Begin oor</Button></div>
          </Panel>
          <div className={classes.stack}>
            <FeedbackPanel kind="correct" title="Mooi so! Kollig op jou." reward={1} action={<Button register="child" size="lg">Volgende</Button>}>
              Een draai om sy eie as neem 24 uur. Dis hoekom ons dag en nag het.
            </FeedbackPanel>
            <FeedbackPanel kind="partial" title="Amper! Jy’s op die regte pad." action={<Button register="child" size="lg">Probeer weer</Button>}>
              Plante maak kos, ja. Onthou ook waarmee: sonlig, water en koolstofdioksied.
            </FeedbackPanel>
            <FeedbackPanel kind="notYet" title="Nog nie — goeie probeerslag!" action={<Button register="child" size="lg">Volgende</Button>}>
              Die antwoord is 24 uur. Ons vra dit later weer.
            </FeedbackPanel>
          </div>
        </Section>

        <Section id="badges" num="05" title="Badges, tags & rewards">
          <div className={classes.grid}>
            <Panel title="Tags & status">
              <div className={classes.row}>
                <SubjectChip>Natuurwetenskappe · Deel 1</SubjectChip>
                <Tag>Graad 5</Tag><Tag tone="new">Nuut</Tag><Tag tone="soon">Toets môre</Tag><Tag tone="ok">aktief</Tag><Tag tone="attention">gepouseer</Tag><Tag tone="problem">Betaling het misluk</Tag>
              </div>
              <div className={classes.row}>
                <ReadinessPill status="onTrack">Op koers</ReadinessPill>
                <ReadinessPill status="needsAttention">Benodig aandag</ReadinessPill>
                <ReadinessPill status="notStarted">Nog nie begin nie</ReadinessPill>
                <ReadinessPill status="onTrack" compact>Op koers</ReadinessPill>
              </div>
            </Panel>
            <Panel title="Rewards (child)">
              <div className={classes.row}><Specimen caption="vonkies counter"><CreditsCounter count={128} label="128 vonkies" /></Specimen></div>
              <NotYet items="streak, reward badge, offer badge, notification count" />
            </Panel>
          </div>
        </Section>

        <Section id="progress" num="06" title="Progress">
          <div className={classes.grid}>
            <Panel title="Child · session">
              <Specimen caption="progress · 16 px"><div style={{ width: "18rem" }}><ProgressBar register="child" value={40} label="Hoe ver jy is" /></div></Specimen>
              <Specimen caption="reward · lime"><div style={{ width: "18rem" }}><ProgressBar register="child" tone="reward" value={64} label="Vonkies na die volgende beloning" /></div></Specimen>
            </Panel>
            <Panel title="Parent · readiness">
              <Specimen caption="on track · 8 px"><div style={{ width: "18rem" }}><ProgressBar register="parent" tone="onTrack" value={72} label="Gereedheid vir Wiskunde" /></div></Specimen>
              <Specimen caption="needs attention"><div style={{ width: "18rem" }}><ProgressBar register="parent" tone="needsAttention" value={38} label="Gereedheid vir Natuurwetenskappe" /></div></Specimen>
            </Panel>
          </div>
          <NotYet items="question dots, readiness ring, stepper" />
        </Section>

        <Section id="cards" num="07" title="Cards, lists & empty states">
          <div className={classes.grid}>
            <ChildSummaryCard name="Anja" detail="Graad 5 · Laerskool Oranjerivier" status="onTrack" statusLabel="Op koers"
              percent={72} percentCaption="gereed vir Wiskunde, Vrydag" href="#cards" linkLabel="Sien Anja se vordering" />
            <ChildSummaryCard name="Pieter" detail="Graad 7 · Hoërskool Potch" status="needsAttention" statusLabel="Benodig aandag"
              percent={38} percentCaption="gereed vir Natuurwetenskappe, Donderdag" href="#cards" linkLabel="Sien Pieter se vordering" />
            <ChildSummaryCard name="Lize" detail="Graad 4" status="notStarted" statusLabel="Nog nie begin nie" href="#cards" linkLabel="Voeg ’n toets by" />
          </div>
          <NotYet items="TestCard, SessionCard (child), list rows, EmptyState" />
        </Section>

        <Section id="alerts" num="08" title="Alerts, banners & toasts">
          <div className={classes.grid}>
            <Alert kind="info" title="Nuwe kwartaal" closeLabel="Maak toe" onClose={() => undefined}>Kwartaal 1 begin op 15 Januarie.</Alert>
            <Alert kind="success" title="Betaling geslaag">Welkom by Slaag. ’n Kwitansie is na jou e-pos gestuur.</Alert>
            <Alert kind="warning" title="Breuke benodig aandag">Anja het vandeesweek nog nie geoefen nie.</Alert>
            <Alert kind="danger" title="Ons kon nie die betaling afhaal nie">Dateer jou kaart op voor 5 Januarie.</Alert>
          </div>
          <div className={classes.row}><Toast message="Punt gestoor vir Anja." actionLabel="Ontdoen" onAction={() => undefined} /></div>
          <NotYet items="promo banner" />
        </Section>

        <Section id="navigation" num="09" title="Navigation">
          <Panel title="Parent top bar (also the back office)">
            <TopBar logo={<Logo />} navLabel="Ouer-navigasie">
              <TopBarLink href="#navigation" aria-current="page">Oorsig</TopBarLink>
              <TopBarLink href="#navigation">Toetse</TopBarLink>
              <TopBarLink href="#navigation">Kinders</TopBarLink>
              <TopBarLink href="#navigation">Rekening</TopBarLink>
            </TopBar>
          </Panel>
          <NotYet items="account menu, tabs, breadcrumbs, pagination, child session bar, child bottom bar" />
        </Section>
        <Section id="overlays" num="10" title="Overlays"><NotYet items="dialog, menu, tooltip (wrap Mantine Modal, Menu and Tooltip)" /></Section>
        <Section id="data" num="11" title="Tables & data">
          <DataTable caption="Komende toetse" rowKey={(r) => r.id} empty="Geen toetse nie."
            rows={[
              { id: "1", child: "Anja", subject: "Wiskunde", date: "Vr 13 Des", sessions: "4 / 6", status: "onTrack" as const, label: "Op koers" },
              { id: "2", child: "Anja", subject: "Natuurwetenskappe", date: "Do 18 Des", sessions: "1 / 6", status: "needsAttention" as const, label: "Benodig aandag" },
              { id: "3", child: "Pieter", subject: "Afrikaans Huistaal", date: "Ma 12 Jan", sessions: "0 / 5", status: "notStarted" as const, label: "Nog nie begin nie" },
            ]}
            columns={[
              { key: "child", header: "Kind", emphasis: true, cell: (r) => r.child },
              { key: "subject", header: "Vak", cell: (r) => r.subject },
              { key: "date", header: "Datum", cell: (r) => r.date },
              { key: "sessions", header: "Sessies", align: "end", cell: (r) => r.sessions },
              { key: "status", header: "Status", cell: (r) => <ReadinessPill status={r.status} compact>{r.label}</ReadinessPill> },
              { key: "actions", header: "", label: "Aksies", cell: () => <Button register="parent" variant="tertiary">Besonderhede</Button> },
            ]} />
          <DataTable caption="Leë tabel" rows={[]} rowKey={() => ""} columns={[]} empty="Geen omskakelfoute nie." />
        </Section>
        <Section id="brand" num="12" title="Brand assets, avatars & icons"><Panel title="Logo"><div className={classes.row}><Specimen caption="Logo · dark (default)"><Logo /></Specimen></div></Panel>
          <NotYet items="Snippie, avatars (the icons are exported from @slaag/ui)" /></Section>
      </main>
    </div>
  );
}
