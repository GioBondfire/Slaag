import { createRouter } from "@tanstack/react-router";
import { ErrorNotice } from "./components/error-notice";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({ routeTree, scrollRestoration: true, defaultErrorComponent: ErrorNotice });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
