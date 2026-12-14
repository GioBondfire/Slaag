import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SlaagProvider } from "../src";
import { KitchenSink } from "./KitchenSink";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing");
createRoot(root).render(
  <StrictMode>
    <SlaagProvider>
      <KitchenSink />
    </SlaagProvider>
  </StrictMode>,
);
