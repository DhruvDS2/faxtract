/**
 * The short recording take at 1600x1000 against a live demo (replay extractor):
 *   drop a fax PDF on the queue -> the referral opens and its fields fill in ->
 *   eligibility (270/271) result -> paused for review -> Approve -> ORM sent · ACK AA.
 * Checks the screen, not pixels: the checks row, the fields and the routing status
 * are all on screen without scrolling, and the console stays clean.
 * TAKE_FAX picks the fax (a corpus name or an absolute path; an unseeded one, uploaded
 * as-is). referral_057 pauses for review with an active, in-network 271.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FAX = path.resolve(HERE, "../../corpus/out", process.env.TAKE_FAX ?? "referral_057.pdf"); // an absolute TAKE_FAX wins
const FAX_NAME = path.basename(FAX); // replay knows the corpus file names: upload as-is

/** Drop a file on the queue the way a desktop drag does: a DataTransfer with the PDF bytes. */
async function dropFile(page: Page, name: string, bytes: number[], type = "application/pdf") {
  await page.evaluate(
    ({ name, bytes, type }) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes)], name, { type }));
      const target = document.querySelector('[data-testid="queue-table"]') ?? document.body;
      for (const t of ["dragenter", "dragover", "drop"]) target.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
    },
    { name, bytes, type },
  );
}

/** Fully inside the viewport, no scrolling. */
async function onScreen(page: Page, testId: string) {
  const box = await page.getByTestId(testId).boundingBox();
  const vp = page.viewportSize()!;
  return !!box && box.y >= 0 && box.y + box.height <= vp.height;
}

test("take: drop -> fields -> eligibility -> approve -> ORM sent · ACK AA", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto("/queue");
  await expect(page.getByTestId("queue-table")).toBeVisible();

  // drop -> the new referral opens while the pipeline reads it
  await dropFile(page, FAX_NAME, [...fs.readFileSync(FAX)]);
  await page.waitForURL(/\/referrals\/[0-9a-f]+$/);
  await expect(page.getByText("Still in the pipeline")).toBeVisible();
  expect(await onScreen(page, "checks")).toBe(true);

  // fields + eligibility land together
  await expect(page.getByText("Still in the pipeline")).toBeHidden({ timeout: 90_000 });
  await expect(page.getByTestId("check-eligibility")).not.toContainText(/Waiting|Not checked/);
  await expect(page.getByTestId("field-patient_last_name")).toBeVisible();
  expect(await onScreen(page, "checks")).toBe(true);
  expect(await onScreen(page, "field-patient_last_name")).toBe(true);

  // paused for review -> Approve -> routed to RIS
  if (await page.getByTestId("btn-approve").isVisible()) {
    await page.getByTestId("btn-approve").click();
    await expect(page.getByTestId("detail-status")).toContainText("Sent to RIS · ACK AA", { timeout: 30_000 });
  }
  await expect(page.getByTestId("check-order")).toContainText("ORM sent · ACK AA", { timeout: 30_000 });
  expect(await onScreen(page, "checks")).toBe(true);
  expect(await onScreen(page, "field-patient_last_name")).toBe(true);
  await page.waitForTimeout(1000); // hold the end frame for the video

  expect(problems).toEqual([]);
});
