import { Alert, Button, DataTable, PageHeader, Stack, Tag, Text } from "@slaag/ui";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { dateTimeFormat, errorText } from "../../i18n";
import { m } from "../../paraglide/messages.js";
import { pipelineStatusFn, resumeSourcePipelineFn, retryRenderFn } from "../../server/content/pipeline.functions";

/**
 * Uploads whose rendering failed (CONTENT-IMPLEMENTATION.md assumption 16a): why, how often, and
 * when the next automatic retry runs. A curator can retry now; a file whose bytes changed in Drive
 * cannot be retried and must be uploaded again as a new file (R25).
 */
export const Route = createFileRoute("/content/render-failures")({
  loader: () => pipelineStatusFn({ data: { filter: {} } }),
  component: RenderFailuresPage,
});

type Outcome = { title: string; ok: boolean; text: string };

/** A reason the system wrote is an i18n key; anything else is the renderer's or Drive's own text. */
const reasonText = (reason: string) => (reason.startsWith("error.") ? errorText(reason) : reason);

function RenderFailuresPage() {
  const sources = Route.useLoaderData();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const when = dateTimeFormat();

  const rows = sources
    .flatMap((s) => s.failures.filter((f) => f.step === "render").map((f) => ({ ...f, title: s.title, paused: s.paused, sourceDocumentId: s.sourceDocumentId })))
    .sort((a, b) => a.title.localeCompare(b.title) || a.uploadId.localeCompare(b.uploadId));

  const run = async (key: string, title: string, action: () => Promise<Omit<Outcome, "title">>) => {
    setBusy(key);
    setOutcome(null);
    try {
      setOutcome({ title, ...(await action()) });
    } catch (err) {
      setOutcome({ title, ok: false, text: errorText(err instanceof Error ? err.message : "error.unexpected") });
    } finally {
      setBusy(null);
      await router.invalidate();
    }
  };

  const retry = (uploadId: string) =>
    run(uploadId, uploadId, async () => {
      const res = await retryRenderFn({ data: { uploadId } });
      return res.renderFailure
        ? { ok: false, text: m.bo_render_still_failing({ reason: reasonText(res.renderFailure.reason) }) }
        : { ok: true, text: m.bo_render_rendered_pages({ count: res.pageVersionIds.length }) };
    });

  const resume = (sourceDocumentId: string, title: string) =>
    run(sourceDocumentId, title, async () => {
      await resumeSourcePipelineFn({ data: { sourceDocumentId } });
      return { ok: true, text: m.bo_render_resumed() };
    });

  return (
    <Stack gap="lg">
      <PageHeader title={m.bo_render_title()} description={m.bo_render_intro()} />
      {outcome && (
        <Alert kind={outcome.ok ? "success" : "danger"} title={outcome.title} closeLabel={m.bo_close()} onClose={() => setOutcome(null)}>
          {outcome.text}
        </Alert>
      )}
      <DataTable
        rows={rows}
        rowKey={(f) => f.uploadId}
        rowProps={(f) => ({ "data-upload-id": f.uploadId })}
        empty={m.bo_render_empty()}
        columns={[
          { key: "source", header: m.bo_render_col_source(), emphasis: true, cell: (f) => f.title },
          { key: "upload", header: m.bo_render_col_upload(), mono: true, cell: (f) => f.uploadId },
          { key: "reason", header: m.bo_render_col_reason(), cell: (f) => reasonText(f.reason) },
          { key: "attempts", header: m.bo_render_col_attempts(), align: "end", cell: (f) => f.attempts },
          {
            key: "next",
            header: m.bo_render_col_next(),
            cell: (f) =>
              !f.retryable ? (
                <Stack gap="xs" align="flex-start">
                  <Tag tone="problem">{m.bo_render_file_changed()}</Tag>
                  <Text size="small">{m.bo_render_file_changed_hint()}</Text>
                </Stack>
              ) : f.retryAt ? (
                <Stack gap="xs" align="flex-start">
                  <Text size="small">{m.bo_render_automatic_at({ when: when.format(new Date(f.retryAt)) })}</Text>
                  {f.paused && (
                    <>
                      <Tag tone="attention">{m.bo_render_source_paused()}</Tag>
                      <Button register="parent" variant="secondary" loading={busy === f.sourceDocumentId} onClick={() => resume(f.sourceDocumentId, f.title)}>
                        {m.bo_render_resume_source()}
                      </Button>
                    </>
                  )}
                </Stack>
              ) : (
                <Tag>{m.bo_render_waiting_for_curator()}</Tag>
              ),
          },
          {
            key: "retry",
            header: "",
            label: m.bo_render_col_action(),
            cell: (f) => (
              <Button register="parent" disabled={!f.retryable} loading={busy === f.uploadId} onClick={() => retry(f.uploadId)}>
                {m.bo_render_retry_now()}
              </Button>
            ),
          },
        ]}
      />
    </Stack>
  );
}
