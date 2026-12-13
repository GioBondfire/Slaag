import { Alert, Badge, Button, Stack, Table, Text, Title } from "@mantine/core";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import {
  pipelineStatusFn,
  resumeSourcePipelineFn,
  retryRenderFn,
} from "../../server/content/pipeline.functions";

/**
 * Uploads whose rendering failed (CONTENT-IMPLEMENTATION.md assumption 16a): why, how often, and
 * when the next automatic retry runs. A curator can retry now; a file whose bytes changed in Drive
 * cannot be retried and must be uploaded again as a new file (R25).
 */
export const Route = createFileRoute("/content/render-failures")({
  loader: () => pipelineStatusFn({ data: { filter: {} } }),
  component: RenderFailuresPage,
});

/** Fixed time zone, so the server-rendered and the hydrated text agree. */
const when = new Intl.DateTimeFormat("af-ZA", {
  timeZone: "Africa/Johannesburg",
  dateStyle: "medium",
  timeStyle: "short",
});

type Outcome = { title: string; ok: boolean; text: string };

/** Reasons the system writes as message keys; anything else is the provider's own text. Placeholder Afrikaans until i18n exists. */
const REASONS: Record<string, string> = {
  "error.upload.checksum_mismatch":
    "Die lêer in Drive verskil van die oplaai (kontrolesom pas nie).",
};
const reasonText = (reason: string) => REASONS[reason] ?? reason;

function RenderFailuresPage() {
  const sources = Route.useLoaderData();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const rows = sources
    .flatMap((s) =>
      s.failures
        .filter((f) => f.step === "render")
        .map((f) => ({
          ...f,
          title: s.title,
          paused: s.paused,
          sourceDocumentId: s.sourceDocumentId,
        })),
    )
    .sort(
      (a, b) =>
        a.title.localeCompare(b.title) || a.uploadId.localeCompare(b.uploadId),
    );

  const run = async (
    key: string,
    title: string,
    action: () => Promise<Omit<Outcome, "title">>,
  ) => {
    setBusy(key);
    setOutcome(null);
    try {
      setOutcome({ title, ...(await action()) });
    } catch (err) {
      setOutcome({
        title,
        ok: false,
        text: err instanceof Error ? err.message : "error.unexpected",
      });
    } finally {
      setBusy(null);
      await router.invalidate();
    }
  };

  const retry = (uploadId: string) =>
    run(uploadId, uploadId, async () => {
      const res = await retryRenderFn({ data: { uploadId } });
      return res.renderFailure
        ? {
            ok: false,
            text: `Steeds misluk: ${reasonText(res.renderFailure.reason)}`,
          }
        : {
            ok: true,
            text: `Omgeskakel: ${res.pageVersionIds.length} bladsy(e).`,
          };
    });

  const resume = (sourceDocumentId: string, title: string) =>
    run(sourceDocumentId, title, async () => {
      await resumeSourcePipelineFn({ data: { sourceDocumentId } });
      return {
        ok: true,
        text: "Bron hervat: die outomatiese pogings gaan voort.",
      };
    });

  return (
    <Stack>
      <Title order={2}>Omskakelfoute</Title>
      <Text c="dimmed" size="sm">
        Oplaaie wat nie in bladsybeelde omgeskakel kon word nie. Die stelsel
        probeer self weer ná 1 minuut, 10 minute en 1 uur; daarna wag dit vir
        jou.
      </Text>
      {outcome && (
        <Alert
          color={outcome.ok ? "green" : "red"}
          title={outcome.title}
          withCloseButton
          onClose={() => setOutcome(null)}
        >
          {outcome.text}
        </Alert>
      )}
      {rows.length === 0 ? (
        <Text>Geen omskakelfoute nie.</Text>
      ) : (
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Bron</Table.Th>
              <Table.Th>Oplaai</Table.Th>
              <Table.Th>Rede</Table.Th>
              <Table.Th>Pogings</Table.Th>
              <Table.Th>Volgende poging</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((f) => (
              <Table.Tr key={f.uploadId} data-upload-id={f.uploadId}>
                <Table.Td>{f.title}</Table.Td>
                <Table.Td>
                  <Text size="sm" ff="monospace">
                    {f.uploadId}
                  </Text>
                </Table.Td>
                <Table.Td>{reasonText(f.reason)}</Table.Td>
                <Table.Td>{f.attempts}</Table.Td>
                <Table.Td>
                  {!f.retryable ? (
                    <Stack gap={4}>
                      <Badge color="red">lêer het verander</Badge>
                      <Text size="sm">
                        Laai die reggemaakte lêer as 'n nuwe oplaai op.
                      </Text>
                    </Stack>
                  ) : f.retryAt ? (
                    <Stack gap={4}>
                      <Text size="sm">
                        outomaties, {when.format(new Date(f.retryAt))}
                      </Text>
                      {f.paused && (
                        <>
                          <Badge color="orange">
                            bron gepouseer: wag tot hervat
                          </Badge>
                          <Button
                            size="compact-xs"
                            variant="light"
                            color="orange"
                            loading={busy === f.sourceDocumentId}
                            onClick={() => resume(f.sourceDocumentId, f.title)}
                          >
                            Hervat bron
                          </Button>
                        </>
                      )}
                    </Stack>
                  ) : (
                    <Badge color="gray">wag vir 'n kurator</Badge>
                  )}
                </Table.Td>
                <Table.Td>
                  <Button
                    size="xs"
                    disabled={!f.retryable}
                    loading={busy === f.uploadId}
                    onClick={() => retry(f.uploadId)}
                  >
                    Probeer nou
                  </Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}
