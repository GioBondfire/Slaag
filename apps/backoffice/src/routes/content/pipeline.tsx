import { Badge, Table, Title } from "@mantine/core";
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
    <>
      <Title order={2} mb="md">
        {m.bo_pipeline_title()}
      </Title>
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{m.bo_pipeline_col_source()}</Table.Th>
            <Table.Th>{m.bo_pipeline_col_pages_by_state()}</Table.Th>
            <Table.Th>{m.bo_pipeline_col_failures()}</Table.Th>
            <Table.Th>{m.bo_pipeline_col_status()}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((r) => (
            <Table.Tr key={r.sourceDocumentId}>
              <Table.Td>{r.title}</Table.Td>
              <Table.Td>
                {Object.entries(r.countsByState)
                  .map(([state, n]) => m.bo_pipeline_state_count({ state: enumLabel("bo_state_", state), count: n ?? 0 }))
                  .join(", ")}
              </Table.Td>
              <Table.Td>{r.failures.length}</Table.Td>
              <Table.Td>{r.paused ? <Badge color="red">{m.bo_pipeline_paused()}</Badge> : <Badge color="green">{m.bo_pipeline_active()}</Badge>}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </>
  );
}
