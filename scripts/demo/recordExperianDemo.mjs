/**
 * Records the Experian walkthrough: vehicle safety inspection visit end to end + the AutoCheck (sandbox) report.
 * Needs `NOTIFY_SANDBOX=true npm run dev` running and `tsx scripts/demo/demoData.ts seed`.
 *   node scripts/demo/recordExperianDemo.mjs <outDir>
 * Output: <outDir>/starkeeper-autocheck-demo.mp4 (1920x1080, burned-in captions).
 */
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve(process.argv[2] || "demo-out");
const BASE = process.env.DEMO_BASE_URL || "http://localhost:8080";
const W = 1600, H = 900;
fs.mkdirSync(OUT, { recursive: true });
const shots = process.env.DEMO_SHOTS === "1";
let shotN = 0;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } } });
const page = await context.newPage();
const pause = (ms) => page.waitForTimeout(ms);

async function caption(step, text, hold = 3200) {
  await page.evaluate(([step, text]) => {
    let el = document.getElementById("__demo_caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "__demo_caption";
      el.style.cssText = "position:fixed;right:28px;top:50%;transform:translateY(-50%);z-index:2147483647;width:470px;background:rgba(17,17,17,.92);color:#fff;font:600 23px/1.4 Inter,Arial,sans-serif;padding:16px 26px;border-left:6px solid #d4a017;box-shadow:0 8px 30px rgba(0,0,0,.35);pointer-events:none";
      document.body.appendChild(el);
    }
    // Visit panel open on the right → caption moves to the left so it never covers the form.
    const sheet = document.querySelector('[role="dialog"]');
    el.style.right = sheet ? "auto" : "28px";
    el.style.left = sheet ? "300px" : "auto";
    el.innerHTML = (step ? `<span style="color:#d4a017;font-size:16px;letter-spacing:.08em;display:block;margin-bottom:4px">${step}</span>` : "") + text;
  }, [step, text]);
  if (shots) await page.screenshot({ path: path.join(OUT, `shot-${String(++shotN).padStart(2, "0")}.png`) });
  await pause(hold);
}

async function card(title, lines, hold = 5200) {
  await page.setContent(`<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#2b1d14;color:#fff;font-family:Inter,Arial,sans-serif">
  <div style="max-width:1150px;padding:40px">
    <div style="color:#d4a017;font-weight:700;letter-spacing:.12em;font-size:18px">STARKEEPER · BRAKE AND LAMP INC (DBA STAR KEEPER)</div>
    <h1 style="font-size:52px;margin:14px 0 26px">${title}</h1>
    <ul style="font-size:26px;line-height:1.6;padding-left:28px;margin:0">${lines.map((l) => `<li>${l}</li>`).join("")}</ul>
  </div></body></html>`);
  if (shots) await page.screenshot({ path: path.join(OUT, `shot-${String(++shotN).padStart(2, "0")}.png`) });
  await pause(hold);
}

const slowType = async (locator, value) => {
  await locator.click();
  await locator.pressSequentially(value, { delay: 45 });
};

// ── 0. Intro ────────────────────────────────────────────────────────────────
await card("Safety inspection visit + AutoCheck report", [
  "How a vehicle inspection station records a safety inspection in StarKeeper",
  "How an AutoCheck vehicle history report would be requested and printed",
  "AutoCheck shown in <b>sandbox</b>: sample data, <b>not Experian data</b>",
  "Demo shop and customer are fictional",
]);

// ── 1. Sign in ──────────────────────────────────────────────────────────────
await page.goto(`${BASE}/login`);
await caption("1 · SIGN IN", "Staff sign in with a one-time code sent to their work email. No shared passwords.");
await slowType(page.getByLabel("Work email"), "demo.owner@starkeeper.demo");
await page.getByRole("button", { name: "Email me a code" }).click();
await pause(2500);
execFileSync("npx", ["tsx", "scripts/demo/demoData.ts", "otp", "246810"], { stdio: "ignore" });
await page.locator("input").first().click();
await page.keyboard.type("246810", { delay: 160 });
await page.waitForURL(/\/admin/, { timeout: 20000 });
await pause(1500);
await caption("1 · SIGN IN", "Every action after this point is tied to this employee in the audit log.");

// ── 2. Check in ─────────────────────────────────────────────────────────────
await page.getByRole("link", { name: "Check in" }).first().click();
await page.waitForURL(/check-in/);
await caption("2 · CHECK IN", "The technician enters the plate, VIN, vehicle and customer when the car arrives.");
const f = (name) => page.locator(`input[name="${name}"]`);
await slowType(f("plate"), "8DEM123");
await slowType(f("vin"), "1HGCM82633A004352");
await slowType(f("modelYear"), "2012");
await slowType(f("odometer"), "118450");
await slowType(f("make"), "Honda");
await slowType(f("model"), "Accord");
await slowType(f("firstName"), "Maria");
await slowType(f("lastName"), "Sample");
await slowType(f("phone"), "9095550142");
await page.getByRole("button", { name: "Continue" }).click();
await pause(3500);
await caption("2 · HISTORY", "StarKeeper shows title history for this VIN when it is connected. Guidance for the technician, not a result.", 4200);
await page.getByRole("button", { name: "Continue" }).click();
await pause(1500);
await caption("2 · PHOTOS", "Optional plate and car photos show the vehicle was at the station.");
await page.getByRole("button", { name: "Save check-in" }).click();
await pause(3000);
await caption("2 · SAVED", "The visit is open. It stays open until there is a receipt or a written reason.", 3800);

// ── 3. Inspection result ────────────────────────────────────────────────────
await page.getByRole("link", { name: "Inspections" }).first().click();
await page.waitForURL(/inspections/);
await pause(2500);
await page.getByRole("cell", { name: "8DEM123" }).first().click();
await pause(2000);
await caption("3 · RESULT", "After checking brakes, lamps, tires and steering, the technician records the safety inspection result.");
await page.getByRole("button", { name: "Pass", exact: true }).click();
await pause(2500);
await caption("3 · RESULT", "Recorded: Pass. This is the station record, not an official certificate.", 3800);

// ── 4. AutoCheck ────────────────────────────────────────────────────────────
const panel = page.getByTestId("vehicle-report");
await panel.scrollIntoViewIfNeeded();
await caption("4 · AUTOCHECK", "The customer is buying this car and asks for a vehicle history report.", 3800);
await caption("4 · AUTOCHECK", "Only when the customer asks: staff confirm their name and check the consent box.", 3800);
await panel.getByRole("checkbox").check();
await pause(1200);
await caption("4 · AUTOCHECK", "StarKeeper sends <b>only the VIN</b>. No driver, owner or DPPA personal data is requested.", 4200);
const popupPromise = page.waitForEvent("popup", { timeout: 20000 });
await panel.getByRole("button", { name: "Run and print report" }).click();
const popup = await popupPromise;
await popup.waitForLoadState();
await popup.bringToFront();
await popup.evaluate(() => (window.print = () => {}));
await pause(5500);
const reportShot = path.join(OUT, "report.png");
await popup.screenshot({ path: reportShot, fullPage: true });
await popup.close();
await page.bringToFront();
// The popup is a separate video; show the report inside the main recording too.
const reportB64 = fs.readFileSync(reportShot).toString("base64");
await page.evaluate((b64) => {
  const o = document.createElement("div");
  o.id = "__demo_report";
  o.style.cssText = "position:fixed;inset:0;z-index:2147483600;background:rgba(0,0,0,.6);display:grid;place-items:center;overflow:hidden";
  o.innerHTML = `<img src="data:image/png;base64,${b64}" style="max-height:92vh;box-shadow:0 10px 40px rgba(0,0,0,.5);background:#fff">`;
  document.body.appendChild(o);
}, reportB64);
await caption("4 · PRINTED COPY", "The report prints at the counter for this customer. The red banner marks it as a SAMPLE until Experian access is live.", 6500);
await caption("4 · PRINTED COPY", "Stored in US storage only, kept 90 days for reprints, then deleted automatically.", 5000);
await page.evaluate(() => document.getElementById("__demo_report")?.remove());
await pause(800);
await panel.scrollIntoViewIfNeeded();
await caption("4 · AUTOCHECK", "The visit shows who asked, when it was run, and the date it will be deleted.", 4200);

// ── 5. Payment ──────────────────────────────────────────────────────────────
await caption("5 · PAYMENT", "The report is a separate line on the customer's receipt.", 3000);
await slowType(page.getByLabel("Amount in dollars"), "59.95");
await slowType(page.getByLabel("AutoCheck report amount (optional)"), "24.95");
await page.getByRole("button", { name: "Take payment" }).last().click();
await page.getByText("Payment saved.").scrollIntoViewIfNeeded().catch(() => {});
await pause(2500);
await caption("5 · PAYMENT", "Receipt issued: Safety inspection $59.95 + AutoCheck report $24.95.", 3800);

// ── 6. Sign off ─────────────────────────────────────────────────────────────
await page.getByRole("button", { name: "Sign off" }).first().click();
await pause(1500);
await caption("6 · SIGN-OFF", "A person signs off the visit. Nothing is sent to Experian or any agency automatically.", 3000);
const confirm = page.getByRole("alertdialog").getByRole("button").last();
await confirm.click();
await pause(2500);
await page.keyboard.press("Escape");

// ── 7. Audit ────────────────────────────────────────────────────────────────
await page.getByRole("link", { name: "Audit" }).first().click().catch(() => page.goto(`${BASE}/admin/audit`));
await pause(3000);
await caption("7 · AUDIT LOG", "Every report request, view and deletion is logged with the employee and time.", 5200);

// ── 8. Data flow ────────────────────────────────────────────────────────────
await card("How AutoCheck data moves", [
  "Request: staff action on a visit, customer consent recorded, <b>VIN only</b>",
  "Inquiry sent from US servers (Vercel, Washington DC region)",
  "Report stored in US object storage, never in the shop database",
  "Printed for that customer only; never resold, never used for credit, insurance or employment",
  "Deleted automatically after 90 days; the audit entry stays",
  "Technical provider: Gomez Framework LLC",
], 9000);

await context.close();
await browser.close();

// Main page video → MP4 1080p.
const vids = fs.readdirSync(OUT).filter((f) => f.endsWith(".webm")).map((f) => path.join(OUT, f));
const main = vids.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
const mp4 = path.join(OUT, "starkeeper-autocheck-demo.mp4");
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", main, "-vf", "scale=1920:1080:flags=lanczos,fps=30", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
console.log(`✅ ${mp4}`);
