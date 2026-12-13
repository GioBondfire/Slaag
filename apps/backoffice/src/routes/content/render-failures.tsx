import { Alert, Badge, Button, Stack, Table, Text, Title } from "@mantine/core";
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
    <Stack>
      <Title order={2}>{m.bo_render_title()}</Title>
      <Text c="dimmed" size="sm">
        {m.bo_render_intro()}
      </Text>
      {outcome && (
        <Alert color={outcome.ok ? "green" : "red"} title={outcome.title} withCloseButton onClose={() => setOutcome(null)}>
          {outcome.text}
        </Alert>
      )}
      {rows.length === 0 ? (
        <Text>{m.bo_render_empty()}</Text>
      ) : (
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{m.bo_render_col_source()}</Table.Th>
              <Table.Th>{m.bo_render_col_upload()}</Table.Th>
              <Table.Th>{m.bo_render_col_reason()}</Table.Th>
              <Table.Th>{m.bo_render_col_attempts()}</Table.Th>
              <Table.Th>{m.bo_render_col_next()}</Table.Th>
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
                      <Badge color="red">{m.bo_render_file_changed()}</Badge>
                      <Text size="sm">{m.bo_render_file_changed_hint()}</Text>
                    </Stack>
                  ) : f.retryAt ? (
                    <Stack gap={4}>
                      <Text size="sm">{m.bo_render_automatic_at({ when: when.format(new Date(f.retryAt)) })}</Text>
                      {f.paused && (
                        <>
                          <Badge color="orange">{m.bo_render_source_paused()}</Badge>
                          <Button size="compact-xs" variant="light" color="orange" loading={busy === f.sourceDocumentId} onClick={() => resume(f.sourceDocumentId, f.title)}>
                            {m.bo_render_resume_source()}
                          </Button>
                        </>
                      )}
                    </Stack>
                  ) : (
                    <Badge color="gray">{m.bo_render_waiting_for_curator()}</Badge>
                  )}
                </Table.Td>
                <Table.Td>
                  <Button size="xs" disabled={!f.retryable} loading={busy === f.uploadId} onClick={() => retry(f.uploadId)}>
                    {m.bo_render_retry_now()}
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
