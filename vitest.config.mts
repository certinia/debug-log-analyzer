import { fileURLToPath } from 'node:url';
import { defineConfig, type TestProjectInlineConfiguration } from 'vitest/config';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

const DOCUSAURUS_ONLY = new Set(['@docusaurus/useBaseUrl', '@theme/ThemedImage']);

const LOG_VIEWER_DOM_TESTS = 'src/**/*.dom.test.ts';

const logViewer = {
  root: here('./log-viewer'),
  resolve: {
    alias: [
      // The webview loads the parser's browser build, which yields without `setImmediate`.
      {
        find: /^@apexdevtools\/apex-log-parser$/,
        replacement: here(
          './log-viewer/node_modules/@apexdevtools/apex-log-parser/dist/browser.js',
        ),
      },
      // `components/VsSelect.ts` extends the real `vscode-single-select`; an empty module
      // would make that `extends undefined` at load.
      {
        find: /^#vscode-elements\/(?!vscode-single-select\.js$).*$/,
        replacement: here('./log-viewer/src/__tests__/mocks/emptyModule.ts'),
      },
      // One bundle, not the ~720-module entry; the path must track pixi's `dist/`.
      {
        find: /^pixi\.js$/,
        replacement: here('./log-viewer/node_modules/pixi.js/dist/pixi.mjs'),
      },
    ],
  },
} satisfies TestProjectInlineConfiguration;

export default defineConfig({
  test: {
    pool: 'vmForks',
    slowTestThreshold: 1000,
    projects: [
      {
        ...logViewer,
        test: {
          name: 'log-viewer-node',
          include: ['src/**/*.test.ts'],
          exclude: [LOG_VIEWER_DOM_TESTS],
          setupFiles: ['src/__tests__/setup.ts'],
          pool: 'threads',
          isolate: false,
        },
      },
      {
        ...logViewer,
        test: {
          name: 'log-viewer-dom',
          include: [LOG_VIEWER_DOM_TESTS],
          setupFiles: ['src/__tests__/setup.dom.ts'],
          environment: 'jsdom',
        },
      },
      {
        root: here('./lana'),
        resolve: {
          alias: [{ find: /^vscode$/, replacement: here('./lana/src/__tests__/mocks/vscode.ts') }],
        },
        test: {
          name: 'lana',
          include: ['src/**/*.test.ts'],
          setupFiles: ['src/__tests__/setup.ts'],
        },
      },
      {
        root: here('./lana-docs'),
        // The Docusaurus tsconfig preserves JSX for its own bundler.
        oxc: { jsx: { runtime: 'automatic' } },
        plugins: [
          {
            // Only Docusaurus's bundler supplies these; the tests mock each, so they need only resolve.
            name: 'docusaurus-virtual-modules',
            resolveId: (id: string) => (DOCUSAURUS_ONLY.has(id) ? `\0${id}` : null),
            load: (id: string) => (DOCUSAURUS_ONLY.has(id.slice(1)) ? 'export default {};' : null),
          },
        ],
        resolve: {
          alias: [{ find: /^@site\/(.*)$/, replacement: here('./lana-docs/$1') }],
        },
        test: {
          name: 'docs',
          include: ['**/__tests__/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          environmentOptions: {
            jsdom: { url: 'http://localhost/debug-log-analyzer/demo/viewer.html' },
          },
        },
      },
    ],
  },
});
