import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initLang } from "./i18n";
import { initTheme } from "./ui/theme";
import { blockNativeContextMenu } from "./ui/AppContextMenu";
import "./index.css";

// Arayüz dili ilk çizimden önce: kayıtlı seçim ya da tarayıcı dili (bkz. src/i18n).
initLang();
// Tema da ilk çizimden önce (bkz. src/ui/theme.ts).
initTheme();
// WebView'in tarayıcı sağ tık menüsü hiç açılmaz; yerine uygulamanın menüsü (bkz. AppContextMenu).
blockNativeContextMenu();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
