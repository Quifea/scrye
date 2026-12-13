import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initLang } from "./i18n";
import "./index.css";

// Arayüz dili ilk çizimden önce: kayıtlı seçim ya da tarayıcı dili (bkz. src/i18n).
initLang();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
