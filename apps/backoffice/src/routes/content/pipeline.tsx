import { DataTable, PageHeader, Stack, Tag } from "@slaag/ui";
import { createFileRoute } from "@tanstack/react-router";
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
      <PageHeader title="Pyplyn" description="Hoe ver elke bron deur die verwerking is." />
      <DataTable
        rows={rows}
        rowKey={(r) => r.sourceDocumentId}
        empty="Nog geen bronne nie."
        columns={[
          { key: "title", header: "Bron", emphasis: true, cell: (r) => r.title },
          {
            key: "states",
            header: "Bladsye per toestand",
            cell: (r) =>
              Object.entries(r.countsByState)
                .map(([state, n]) => `${state}: ${n}`)
                .join(", "),
          },
          { key: "failures", header: "Mislukkings", align: "end", cell: (r) => r.failures.length },
          { key: "status", header: "Status", cell: (r) => (r.paused ? <Tag tone="attention">gepouseer</Tag> : <Tag tone="ok">aktief</Tag>) },
        ]}
      />
    </Stack>
  );
}
