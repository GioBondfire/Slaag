import { Alert, Button, Group, SegmentedControl, Stack, Table, Text, Title } from "@mantine/core";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { enumLabel, errorText } from "../../i18n";
import { m } from "../../paraglide/messages.js";
import { acceptCandidateMatchFn, approveCandidateAsNewFactFn, rejectCandidateFn, reviewQueueFn } from "../../server/content/review.functions";

const Search = z.object({ kind: z.enum(["candidates", "fact_cores", "anchors", "link_sets", "questions", "sampled_questions", "problem_reports", "spot_checks"]).default("candidates") });
/** The queues offered as tabs (link sets have no screen yet). */
const KINDS = ["candidates", "fact_cores", "anchors", "questions", "sampled_questions", "problem_reports", "spot_checks"] as const;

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
    <Stack>
      <Title order={2}>{m.bo_review_title()}</Title>
      <SegmentedControl
        value={kind}
        onChange={(k) => navigate({ search: { kind: k as typeof kind } })}
        data={KINDS.map((k) => ({ value: k, label: enumLabel("bo_review_kind_", k) }))}
      />
      {failure && (
        <Alert color="red" title={m.bo_action_failed_title()} withCloseButton onClose={() => setFailure(null)}>
          {errorText(failure)}
        </Alert>
      )}
      <Table striped>
        <Table.Tbody>
          {rows.map((r) => (
            <Table.Tr key={`${r.itemId}:${r.version ?? ""}`}>
              <Table.Td>
                <Text>{r.summary}</Text>
                {r.doubts.length > 0 && (
                  <Text size="sm" c="orange">
                    {r.doubts.join("; ")}
                  </Text>
                )}
              </Table.Td>
              <Table.Td>
                {r.itemKind === "fact_candidate" && (
                  <Group gap="xs">
                    <Button size="xs" onClick={() => act(approveCandidateAsNewFactFn({ data: { candidateId: r.itemId } }))}>
                      {m.bo_review_approve()}
                    </Button>
                    <Button size="xs" variant="light" onClick={() => act(acceptCandidateMatchFn({ data: { candidateId: r.itemId } }))}>
                      {m.bo_review_accept_match()}
                    </Button>
                    <Button size="xs" color="red" variant="light" onClick={() => act(rejectCandidateFn({ data: { candidateId: r.itemId, reason: "verwerp" } }))}>
                      {m.bo_review_reject()}
                    </Button>
                  </Group>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}
