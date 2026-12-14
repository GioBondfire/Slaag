import { Alert, Button, DataTable, PageHeader, Stack, Tag, Text } from "@slaag/ui";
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
    <Stack gap="lg">
      <PageHeader
        title="Omskakelfoute"
        description="Oplaaie wat nie in bladsybeelde omgeskakel kon word nie. Die stelsel probeer self weer ná 1 minuut, 10 minute en 1 uur; daarna wag dit vir jou."
      />
      {outcome && (
        <Alert kind={outcome.ok ? "success" : "danger"} title={outcome.title} closeLabel="Maak toe" onClose={() => setOutcome(null)}>
          {outcome.text}
        </Alert>
      )}
      <DataTable
        rows={rows}
        rowKey={(f) => f.uploadId}
        rowProps={(f) => ({ "data-upload-id": f.uploadId })}
        empty="Geen omskakelfoute nie."
        columns={[
          { key: "source", header: "Bron", emphasis: true, cell: (f) => f.title },
          { key: "upload", header: "Oplaai", mono: true, cell: (f) => f.uploadId },
          { key: "reason", header: "Rede", cell: (f) => reasonText(f.reason) },
          { key: "attempts", header: "Pogings", align: "end", cell: (f) => f.attempts },
          {
            key: "next",
            header: "Volgende poging",
            cell: (f) =>
              !f.retryable ? (
                <Stack gap="xs" align="flex-start">
                  <Tag tone="problem">lêer het verander</Tag>
                  <Text size="small">Laai die reggemaakte lêer as 'n nuwe oplaai op.</Text>
                </Stack>
              ) : f.retryAt ? (
                <Stack gap="xs" align="flex-start">
                  <Text size="small">outomaties, {when.format(new Date(f.retryAt))}</Text>
                  {f.paused && (
                    <>
                      <Tag tone="attention">bron gepouseer: wag tot hervat</Tag>
                      <Button register="parent" variant="secondary" loading={busy === f.sourceDocumentId} onClick={() => resume(f.sourceDocumentId, f.title)}>
                        Hervat bron
                      </Button>
                    </>
                  )}
                </Stack>
              ) : (
                <Tag>wag vir 'n kurator</Tag>
              ),
          },
          {
            key: "retry",
            header: "",
            label: "Aksie",
            cell: (f) => (
              <Button register="parent" disabled={!f.retryable} loading={busy === f.uploadId} onClick={() => retry(f.uploadId)}>
                Probeer nou
              </Button>
            ),
          },
        ]}
      />
    </Stack>
  );
}
