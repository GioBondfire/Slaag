import { Button, Group, SegmentedControl, Stack, Table, Text, Title } from "@mantine/core";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { acceptCandidateMatchFn, approveCandidateAsNewFactFn, rejectCandidateFn, reviewQueueFn } from "../../server/content/review.functions";

const Search = z.object({ kind: z.enum(["candidates", "fact_cores", "anchors", "link_sets", "questions", "sampled_questions", "problem_reports", "spot_checks"]).default("candidates") });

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
  const act = async (work: Promise<unknown>) => {
    await work;
    await router.invalidate();
  };
  return (
    <Stack>
      <Title order={2}>Hersieningsry</Title>
      <SegmentedControl
        value={kind}
        onChange={(k) => navigate({ search: { kind: k as typeof kind } })}
        data={["candidates", "fact_cores", "anchors", "questions", "sampled_questions", "problem_reports", "spot_checks"]}
      />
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
                      Keur goed
                    </Button>
                    <Button size="xs" variant="light" onClick={() => act(acceptCandidateMatchFn({ data: { candidateId: r.itemId } }))}>
                      Aanvaar pasmaat
                    </Button>
                    <Button size="xs" color="red" variant="light" onClick={() => act(rejectCandidateFn({ data: { candidateId: r.itemId, reason: "verwerp" } }))}>
                      Verwerp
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
