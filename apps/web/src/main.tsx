import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./index.css";
import { isLowPowerDevice } from "./lib/device.ts";
import { initPwaVersionWatcher } from "./lib/pwaVersion.ts";

initPwaVersionWatcher();

const lowPower = isLowPowerDevice();
if (lowPower) {
  document.documentElement.classList.add("low-power");
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element #root not found");
}

createRoot(rootElement).render(
  <StrictMode>
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion={lowPower ? "always" : "user"}>
        <App />
      </MotionConfig>
    </LazyMotion>
  </StrictMode>,
);
