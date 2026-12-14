// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Alert, AnswerChoice, Button, ChildSummaryCard, FeedbackPanel, ProgressBar, ReadinessPill, SlaagProvider, Toast } from "./index";

// jsdom has no matchMedia; Mantine reads it for the colour scheme.
window.matchMedia ??= ((query: string) => ({
  matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
})) as typeof window.matchMedia;

const r = (ui: React.ReactElement) => render(<SlaagProvider>{ui}</SlaagProvider>);
afterEach(cleanup);

describe("@slaag/ui", () => {
  it("Button marks its register, variant and size for the brand CSS", () => {
    r(<Button register="child" variant="signature" size="lg">Volgende</Button>);
    const b = screen.getByRole("button", { name: "Volgende" });
    expect(b.dataset.register).toBe("child");
    expect(b.dataset.variant).toBe("signature");
    expect(b.dataset.size).toBe("lg");
  });

  it("Button renders a link when given href, and ignores clicks while loading", () => {
    const onClick = vi.fn();
    r(<><Button register="parent" href="/toetse">Toetse</Button><Button register="parent" loading onClick={onClick}>Stoor</Button></>);
    expect(screen.getByRole("link", { name: "Toetse" }).getAttribute("href")).toBe("/toetse");
    fireEvent.click(screen.getByRole("button", { name: "Stoor" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("AnswerChoice can be picked only while idle and reads out its result", () => {
    r(<><AnswerChoice letter="A">12 uur</AnswerChoice><AnswerChoice letter="B" state="correct" stateLabel="reg">24 uur</AnswerChoice></>);
    expect((screen.getByRole("button", { name: /12 uur/ }) as HTMLButtonElement).disabled).toBe(false);
    const right = screen.getByRole("button", { name: /24 uur/ }) as HTMLButtonElement;
    expect(right.disabled).toBe(true);
    expect(right.textContent).toContain("reg");
  });

  it("FeedbackPanel and Toast announce politely; a danger Alert interrupts", () => {
    r(<><FeedbackPanel kind="notYet" title="Nog nie">Probeer weer.</FeedbackPanel><Toast message="Gestoor." />
      <Alert kind="danger" title="Betaling het misluk" /></>);
    expect(screen.getAllByRole("status")).toHaveLength(2);
    expect(screen.getByRole("alert").textContent).toContain("Betaling het misluk");
  });

  it("ReadinessPill, ProgressBar and ChildSummaryCard show readiness in words and numbers", () => {
    r(<><ReadinessPill status="needsAttention">Benodig aandag</ReadinessPill><ProgressBar register="child" value={140} label="Hoe ver" />
      <ChildSummaryCard name="Anja" detail="Graad 5" status="onTrack" statusLabel="Op koers" percent={72} href="/anja" linkLabel="Sien Anja" /></>);
    expect(screen.getByText("Benodig aandag").dataset.status).toBe("needsAttention");
    expect(screen.getByRole("progressbar", { name: "Hoe ver" }).getAttribute("aria-valuenow")).toBe("100");
    expect(screen.getByRole("article", { name: "Anja" }).textContent).toContain("72%");
  });
});
