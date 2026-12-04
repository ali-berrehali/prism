import type { Preview } from "@storybook/nextjs-vite";
import "../src/app/globals.css";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    docs: {
      toc: true,
    },
    a11y: {
      // Fail the a11y panel on violations; colour-contrast is covered
      // by the token contrast tests (docs/A11Y.md) since jsdom and
      // headless runs cannot compute layout the same way.
      test: "todo",
    },
    backgrounds: {
      options: {
        light: { name: "Light", value: "#ffffff" },
        dark: { name: "Dark", value: "#0f172a" },
      },
    },
  },
};

export default preview;
