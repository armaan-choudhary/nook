import type { FullConfig } from "@playwright/test";

// Compiling a new route on demand can reload another worker's open drawer.
// Compile the fixture routes before any browser begins an interaction.
export default async function prepareRoutes(config: FullConfig) {
  const origin = config.projects[0]?.use.baseURL;
  if (!origin) throw new Error("Missing Playwright base URL");
  for (const route of ["/", "/visit", "/auth", "/exchanges/ex_winter_6", "/exchange/join"]) {
    const response = await fetch(new URL(route, origin));
    await response.arrayBuffer();
    if (!response.ok) throw new Error(`Fixture route ${route} returned ${response.status}`);
  }
}
