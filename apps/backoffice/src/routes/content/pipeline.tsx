import { Alert, Badge, Button, Table, Text, Title } from "@mantine/core";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { aiProviderHoldsFn, resumeAiProviderFn } from "../../server/content/ai-routing.functions";
import { pipelineStatusFn } from "../../server/content/pipeline.functions";

/** Pipeline status per source, and any AI provider holding work (minimal first-pass screen). */
export const Route = createFileRoute("/content/pipeline")({
  loader: async () => {
    const [rows, holds] = await Promise.all([pipelineStatusFn({ data: { filter: {} } }), aiProviderHoldsFn({ data: {} })]);
    return { rows, holds };
  },
  component: PipelinePage,
});

/** Fixed time zone, so the server-rendered and the hydrated text agree. */
const when = new Intl.DateTimeFormat("af-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" });

/** Placeholder Afrikaans until i18n exists. */
const HOLD_REASON: Record<string, string> = {
  out_of_credit: "Die KI-krediet is op.",
  key_refused: "Die KI-sleutel word geweier.",
};

function PipelinePage() {
  const { rows, holds } = Route.useLoaderData();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resume = async (provider: string) => {
    setBusy(provider);
    setError(null);
    try {
      await resumeAiProviderFn({ data: { provider } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "error.unexpected");
    } finally {
      setBusy(null);
      await router.invalidate();
    }
  };

  return (
    <>
      <Title order={2} mb="md">
        Pyplyn
      </Title>
      {holds.map((h) => (
        <Alert key={h.provider} color="red" title={`KI-werk gestop: ${h.provider}`} mb="md">
          <Text>
            {HOLD_REASON[h.reason] ?? h.reason} Sedert {when.format(new Date(h.since))}; {h.waitingTasks} take wag. Niks het misluk nie: die werk gaan voort
            sodra dit hervat word.
          </Text>
          <Text size="sm" c="dimmed" mb="sm">
            {h.message}
          </Text>
          <Button color="red" loading={busy === h.provider} onClick={() => resume(h.provider)}>
            Hervat (krediet is aangevul)
          </Button>
        </Alert>
      ))}
      {error && (
        <Alert color="red" mb="md">
          {error}
        </Alert>
      )}
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Bron</Table.Th>
            <Table.Th>Bladsye per toestand</Table.Th>
            <Table.Th>Mislukkings</Table.Th>
            <Table.Th>Status</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((r) => (
            <Table.Tr key={r.sourceDocumentId}>
              <Table.Td>{r.title}</Table.Td>
              <Table.Td>
                {Object.entries(r.countsByState)
                  .map(([state, n]) => `${state}: ${n}`)
                  .join(", ")}
              </Table.Td>
              <Table.Td>{r.failures.length}</Table.Td>
              <Table.Td>{r.paused ? <Badge color="red">gepouseer</Badge> : <Badge color="green">aktief</Badge>}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </>
  );
}
