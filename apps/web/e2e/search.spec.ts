import { expect, test } from "@playwright/test";

// What search engines, answer engines and link previews read.

const SITE = "https://quillnote.littlelift.tech";

/** The rules robots.txt gives a crawler: its own group if it has one, else the `*` group. */
function rulesFor(robots: string, agent: string): string[] {
  const groups: { agents: string[]; rules: string[] }[] = [];
  for (const line of robots.split("\n")) {
    const [field, value] = [line.slice(0, line.indexOf(":")).trim().toLowerCase(), line.slice(line.indexOf(":") + 1).trim()];
    if (field === "user-agent") {
      if (groups.length === 0 || groups.at(-1)?.rules.length) groups.push({ agents: [], rules: [] });
      groups.at(-1)?.agents.push(value.toLowerCase());
    } else if (field === "allow" || field === "disallow") groups.at(-1)?.rules.push(`${field} ${value}`);
  }
  const named = (name: string) => groups.find(({ agents }) => agents.includes(name));
  return (named(agent.toLowerCase()) ?? named("*"))?.rules ?? [];
}

test("robots.txt lets search and answer crawlers read every page, and points to the sitemap", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  const robots = await response.text();
  for (const agent of ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Applebot", "SomeOtherBot"]) {
    expect(rulesFor(robots, agent), agent).toEqual(["allow /"]);
  }
  expect(robots).toContain(`Sitemap: ${SITE}/sitemap.xml`);
});

test("every sitemap address is a page on this site that names itself as canonical", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(200);
  const urls = [...(await response.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url ?? "");
  expect(urls).toContain(`${SITE}/`);
  for (const url of urls) {
    expect(url.startsWith(`${SITE}/`), url).toBe(true);
    const page = await request.get(url.slice(SITE.length));
    expect(page.status(), url).toBe(200);
    const canonical = (await page.text()).match(/<link rel="canonical" href="([^"]*)"/)?.[1];
    expect(new URL(canonical ?? "").href, url).toBe(url);
  }
});

test("a shared link shows the site's title, description and image", async ({ page, request }) => {
  await page.goto("/");
  const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`).getAttribute("content");
  expect(await meta("og:title")).toBe(await page.title());
  expect(await meta("og:description")).toBe(await meta("description"));
  expect(await meta("og:url")).toMatch(new RegExp(`^${SITE}/?$`));
  expect(await meta("twitter:card")).toBe("summary_large_image");
  expect(await meta("og:image:alt")).toBeTruthy();

  const image = new URL((await meta("og:image")) ?? "");
  expect(image.origin).toBe(SITE);
  const response = await request.get(image.pathname);
  expect(response.headers()["content-type"]).toBe("image/png");
  // A PNG's width and height are the two numbers at byte 16.
  const png = await response.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("the structured data describes the published package", async ({ page }) => {
  await page.goto("/");
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "");
  expect(data).toMatchObject({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "quillnote",
    url: `${SITE}/`,
    softwareRequirements: "Node.js 22.13 or newer",
    offers: { "@type": "Offer", price: "0" },
    license: "https://opensource.org/license/mit",
  });
  // We have no ratings or reviews, so none are claimed.
  expect(data).not.toHaveProperty("aggregateRating");
  expect(data).not.toHaveProperty("review");
});
