/** What Bun's dev server gives a module (the web project has no Bun types); undefined in the built site. */
interface ImportMeta { hot?: { accept(): void; data: Record<string, unknown> } }
