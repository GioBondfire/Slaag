import { Badge, Table, Title } from "@mantine/core";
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
    <>
      <Title order={2} mb="md">
        Pyplyn
      </Title>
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
