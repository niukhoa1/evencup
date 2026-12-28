import { createRoot, hydrateRoot } from "react-dom/client";
import { LiveData } from "./LiveData.tsx";
import "../styles.css";
import "./live.css";

const root = document.getElementById("root")!;
if (root.firstElementChild) hydrateRoot(root, <LiveData />);
else createRoot(root).render(<LiveData />);
