import { expect, test } from "./stackwatch.ts";

interface Manifest {
  display: string;
  icons: { src: string; sizes: string }[];
}

// A missing file answers with the dashboard's HTML and 200, so a wrong path breaks the installed
// app without an error: every picture is loaded and measured here.
test("the dashboard has what a phone needs to install it", async ({ page, request }) => {
  await page.goto("/");
  const href = (rel: string) => page.locator(`link[rel=${rel}]`).getAttribute("href");
  const response = await request.get((await href("manifest")) ?? "");
  const manifest = (await response.json()) as Manifest;
  expect(manifest.display).toBe("standalone");

  const sizeOf = (src: string) =>
    page.evaluate<string>(`(async () => {
      const image = new Image();
      image.src = ${JSON.stringify(src)};
      await image.decode();
      return image.naturalWidth + "x" + image.naturalHeight;
    })()`);
  const sizes = manifest.icons.map((icon) => icon.sizes);
  // What Chrome asks for.
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const icon of manifest.icons) expect(await sizeOf(icon.src), icon.src).toBe(icon.sizes);
  expect(await sizeOf((await href("apple-touch-icon")) ?? "")).toBe("180x180");
  // iPhone 17, upright.
  expect(await sizeOf((await href("apple-touch-startup-image")) ?? "")).toBe("1206x2622");
});

test("the splash shows until the dashboard is there", async ({ browser, baseURL, page }) => {
  const withoutScript = await browser.newPage({ baseURL, javaScriptEnabled: false });
  await withoutScript.goto("/");
  await expect(withoutScript.locator(".splash")).toBeVisible();
  await withoutScript.close();

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.locator(".splash")).toHaveCount(0);
});
