import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

// Static hosts can serve the root fallback for a directory without its slash.
if (location.pathname === "/docs") {
  location.replace("/docs/" + location.search + location.hash);
} else {
  const { default: App } = await import("./App.jsx");
  createRoot(document.getElementById("root")).render(<StrictMode><App /></StrictMode>);
}
