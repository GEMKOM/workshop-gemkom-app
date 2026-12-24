import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// How long findBy... and waitFor keep looking (1 s by default): a busy build
// machine needs more, and a passing test never waits it out.
configure({ asyncUtilTimeout: 5_000 });

// Tests that opt into the node environment (vite/*.test.ts) have no window.
if (typeof window !== 'undefined') {
  // Mantine reads these on mount; jsdom does not implement them.
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });

  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;

  // Textarea autosize listens for web fonts loading; jsdom has no FontFaceSet.
  if (!('fonts' in document)) {
    Object.defineProperty(document, 'fonts', {
      value: {
        addEventListener: () => {},
        removeEventListener: () => {},
        ready: Promise.resolve(),
      },
    });
  }
}
