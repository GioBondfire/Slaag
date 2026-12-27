import { renderEmail, renderPush } from "@slaag/notification-templates";
import type { MessageRenderer } from "../../../application/ports/message-renderer.js";

/** The texts and layouts of packages/notification-templates. */
export const templateRenderer: MessageRenderer = {
  email: (type, content, to) => renderEmail(type, content, to),
  push: (type, content, to) => renderPush(type, content, to),
};
