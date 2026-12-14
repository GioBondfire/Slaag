import { DataTable, PageHeader, Stack, Tag } from "@slaag/ui";
import { createFileRoute } from "@tanstack/react-router";
import { enumLabel } from "../../i18n";
import { m } from "../../paraglide/messages.js";
import { pipelineStatusFn } from "../../server/content/pipeline.functions";

/** Pipeline status per source (minimal first-pass screen). */
export const Route = createFileRoute("/content/pipeline")({
  loader: () => pipelineStatusFn({ data: { filter: {} } }),
  component: PipelinePage,
});

function PipelinePage() {
  const rows = Route.useLoaderData();
  return (
    <Stack gap="lg">
      <PageHeader title={m.bo_pipeline_title()} description={m.bo_pipeline_intro()} />
      <DataTable
        rows={rows}
        rowKey={(r) => r.sourceDocumentId}
        empty={m.bo_pipeline_empty()}
        columns={[
          { key: "title", header: m.bo_pipeline_col_source(), emphasis: true, cell: (r) => r.title },
          {
            key: "states",
            header: m.bo_pipeline_col_pages_by_state(),
            cell: (r) =>
              Object.entries(r.countsByState)
                .map(([state, n]) => m.bo_pipeline_state_count({ state: enumLabel("bo_state_", state), count: n ?? 0 }))
                .join(", "),
          },
          { key: "failures", header: m.bo_pipeline_col_failures(), align: "end", cell: (r) => r.failures.length },
          {
            key: "status",
            header: m.bo_pipeline_col_status(),
            cell: (r) => (r.paused ? <Tag tone="attention">{m.bo_pipeline_paused()}</Tag> : <Tag tone="ok">{m.bo_pipeline_active()}</Tag>),
          },
        ]}
      />
    </Stack>
  );
}
