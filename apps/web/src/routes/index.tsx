import { Text } from "@slaag/ui";
import { createFileRoute } from "@tanstack/react-router";
import { m } from "../paraglide/messages.js";

/** A placeholder: this app has Identity's server side, and no screens yet. */
export const Route = createFileRoute("/")({ component: () => <Text>{m.web_placeholder()}</Text> });
