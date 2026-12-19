import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initLang } from "./i18n";
import { initTheme } from "./ui/theme";
import { blockNativeContextMenu } from "./ui/AppContextMenu";
import "./index.css";

// Apply the saved language or default to English before the first render.
initLang();
// Apply the theme before the first render.
initTheme();
// Use AppContextMenu in place of the WebView's native context menu.
blockNativeContextMenu();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
