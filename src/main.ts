/// <reference types="vite/client" />

import { GameApp } from './app';

let activeApp: GameApp | null = null;

function boot(): void {
  if (activeApp) {
    activeApp.dispose();
    activeApp = null;
  }
  activeApp = new GameApp({
    autoStartLoop: true,
    exposeDebugBridge: true,
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    activeApp?.dispose();
    activeApp = null;
  });
}
