import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import type { z } from "zod";
import { ErrorResponse, MOBILE_IDENTITY_BASE, mobileIdentityOperations } from "./identity/mobile-api.js";
import { MOBILE_NOTIFICATIONS_BASE, mobileNotificationsOperations } from "./notifications/mobile-api.js";

/**
 * The mobile API as OpenAPI 3.1, made from the Zod schemas. Committed as packages/contracts/openapi.json;
 * `pnpm --filter @slaag/contracts openapi` rewrites it and a test fails when it is out of date.
 */
export function openApiDocument() {
  const registry = new OpenAPIRegistry();
  const bearer = (description: string) => ({ type: "http" as const, scheme: "bearer", description });
  registry.registerComponent("securitySchemes", "parent", bearer("The parent's sign-in token"));
  registry.registerComponent("securitySchemes", "handOver", bearer("The hand-over token of child mode"));
  registry.registerComponent("securitySchemes", "child", bearer("A child's access token"));
  for (const { base, name, credentials, op } of operations()) {
    registry.registerPath({
      method: "post",
      path: `${base}/${name}`,
      operationId: name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()),
      security: credentials.map((c) => ({ [c]: [] })),
      request: { body: { required: true, content: { "application/json": { schema: op.request } } } },
      responses: {
        200: { description: "The outcome", content: { "application/json": { schema: op.response } } },
        default: { description: "Refused", content: { "application/json": { schema: ErrorResponse } } },
      },
    });
  }
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({ openapi: "3.1.0", info: { title: "Slaag mobile API", version: "1" } });
}

interface Operation {
  base: string;
  name: string;
  /** Any one of them. */
  credentials: readonly string[];
  op: { request: z.ZodType; response: z.ZodType };
}
const operations = (): Operation[] => [
  ...Object.entries(mobileIdentityOperations).map(([name, op]) => ({ base: MOBILE_IDENTITY_BASE, name, credentials: op.credential === "none" ? [] : [op.credential], op })),
  ...Object.entries(mobileNotificationsOperations).map(([name, op]) => ({ base: MOBILE_NOTIFICATIONS_BASE, name, credentials: op.credential, op })),
];

export const openApiText = (): string => `${JSON.stringify(openApiDocument(), null, 2)}\n`;
