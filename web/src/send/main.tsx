import { createRoot, hydrateRoot } from "react-dom/client";
import { Send } from "./Send.tsx";
import "../styles.css";
import "./send.css";

const root = document.getElementById("root")!;
if (root.firstElementChild) hydrateRoot(root, <Send />);
else createRoot(root).render(<Send />);
