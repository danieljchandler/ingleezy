import { createRoot } from "react-dom/client";
import "./index.css";
import "./lib/storageBootstrap";
import { runBrandMigration } from "./lib/brandMigration";
import { initTheme } from "./lib/theme";
import { registerServiceWorker } from "./lib/serviceWorker";
import { applyDocumentDirection, loadInterfaceLanguage } from "./lib/interfaceLanguage";

runBrandMigration();
// Before render, so a dark device never flashes a light frame.
initTheme();
// Likewise the page direction: an English-interface learner never sees an RTL frame.
applyDocumentDirection(loadInterfaceLanguage());
registerServiceWorker();


const root = document.getElementById("root");

const boot = async () => {
  try {
    const { default: App } = await import("./App.tsx");
    createRoot(root!).render(<App />);
  } catch (err) {
    console.error("[boot] FATAL render error:", err);
    if (root) {
      root.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;min-height:100vh;font-family:sans-serif;flex-direction:column;gap:12px;background:#161616;color:#F2F2F2"><p style="font-size:18px;color:#F2F2F2">⚠️ التطبيق ما قدر يشتغل</p><pre style="font-size:12px;color:#A3A3A3;max-width:90vw;overflow:auto">${String(err)}</pre><button onclick="location.reload()" style="padding:8px 16px;border-radius:8px;background:#F2F2F2;color:#161616;border:none;cursor:pointer">أعد التحميل</button></div>`;
    }
  }
};

void boot();
