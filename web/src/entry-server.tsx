import { renderToString } from "react-dom/server";
import { App } from "./App.tsx";
import { practice } from "./send/config.ts";
import { Send } from "./send/Send.tsx";

/** The first view of every page of the build. The send page exists only while a practice season is open. */
export const pages = (): Record<string, string> => ({
  "index.html": renderToString(<App />),
  ...(practice && { "send/index.html": renderToString(<Send />) }),
});
