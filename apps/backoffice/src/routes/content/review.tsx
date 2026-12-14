import { Alert, Button, DataTable, Group, PageHeader, SegmentedControl, Stack, Text } from "@slaag/ui";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { acceptCandidateMatchFn, approveCandidateAsNewFactFn, rejectCandidateFn, reviewQueueFn } from "../../server/content/review.functions";

const KINDS = ["candidates", "fact_cores", "anchors", "link_sets", "questions", "sampled_questions", "problem_reports", "spot_checks"] as const;
type Kind = (typeof KINDS)[number];
/** The queues offered in the switcher (link_sets is reached by URL only, as before). */
const SHOWN: Kind[] = ["candidates", "fact_cores", "anchors", "questions", "sampled_questions", "problem_reports", "spot_checks"];

/**
 * Afrikaans names for the queues (literal strings until i18n is set up; CONTENT-IMPLEMENTATION.md).
 * A Record over every kind, so a new queue cannot appear without a label.
 */
const QUEUE_LABELS: Record<Kind, string> = {
  candidates: "Feitkandidate",
  fact_cores: "Feitkerne",
  anchors: "Bronankers",
  link_sets: "Skakelstelle",
  questions: "Vrae",
  sampled_questions: "Steekproefvrae",
  problem_reports: "Probleemverslae",
  spot_checks: "Steekproefkontroles",
};

const Search = z.object({ kind: z.enum(KINDS).default("candidates") });

/** The curator's review queues (minimal first-pass screen: list plus Gate 1 decisions). */
export const Route = createFileRoute("/content/review")({
  validateSearch: Search,
  loaderDeps: ({ search }) => ({ kind: search.kind }),
  loader: ({ deps }) => reviewQueueFn({ data: { kind: deps.kind, filter: {} } }),
  component: ReviewPage,
});

function ReviewPage() {
  const rows = Route.useLoaderData();
  const { kind } = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  /** Runs a decision; a refusal (422, 409, 403…) is shown above the queue instead of failing silently. */
  const act = async (work: Promise<unknown>) => {
    setFailure(null);
    try {
      await work;
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "error.unexpected");
    }
    await router.invalidate();
  };
  return (
    <Stack gap="lg">
      <PageHeader title="Hersieningsry" description="Items wat op 'n kurator se besluit wag." />
      <SegmentedControl label="Ry" value={kind} onChange={(k) => navigate({ search: { kind: k } })} options={SHOWN.map((k) => ({ value: k, label: QUEUE_LABELS[k] }))} />
      {failure && (
        <Alert kind="danger" title="Kon nie gedoen word nie" closeLabel="Maak toe" onClose={() => setFailure(null)}>
          {failure}
        </Alert>
      )}
      <DataTable
        rows={rows}
        rowKey={(r) => `${r.itemId}:${r.version ?? ""}`}
        empty="Niks in hierdie ry nie."
        columns={[
          {
            key: "item",
            header: "Item",
            cell: (r) => (
              <Stack gap="xs">
                <Text>{r.summary}</Text>
                {r.doubts.length > 0 && (
                  <Text tone="accent" size="small">
                    {r.doubts.join("; ")}
                  </Text>
                )}
              </Stack>
            ),
          },
          {
            key: "actions",
            header: "",
            label: "Besluite",
            cell: (r) =>
              r.itemKind === "fact_candidate" && (
                <Group gap="xs" wrap="nowrap">
                  <Button register="parent" onClick={() => act(approveCandidateAsNewFactFn({ data: { candidateId: r.itemId } }))}>
                    Keur goed
                  </Button>
                  <Button register="parent" variant="tonal" onClick={() => act(acceptCandidateMatchFn({ data: { candidateId: r.itemId } }))}>
                    Aanvaar pasmaat
                  </Button>
                  <Button register="parent" variant="secondary" onClick={() => act(rejectCandidateFn({ data: { candidateId: r.itemId, reason: "verwerp" } }))}>
                    Verwerp
                  </Button>
                </Group>
              ),
          },
        ]}
      />
    </Stack>
  );
}
