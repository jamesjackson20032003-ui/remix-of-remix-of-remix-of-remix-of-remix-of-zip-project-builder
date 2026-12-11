// Export the same game as the main route, without a server or router.
import { createRoot } from "react-dom/client";
import { Game } from "./components/Game";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Game />);