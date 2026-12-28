import React, { useEffect } from "react";
import { AppShell } from "./components/layout/AppShell";
import { useTelemetryStore } from "./store/useTelemetryStore";

export const App: React.FC = () => {
  const loadDemo = useTelemetryStore((s) => s.loadDemo);

  useEffect(() => {
    loadDemo("GT3");
  }, [loadDemo]);

  return <AppShell />;
};

export default App;
