import { expect, test } from "bun:test";
import en from "../_locales/en/messages.json";
import zh from "../_locales/zh_CN/messages.json";
import manifest from "../manifest.json";
import { newer, nextStep, type Revision } from "../src/store";

const rev = (state: string, crxVersion: string): Revision => ({ state, distributionChannels: [{ crxVersion }] });

test("versions compare number by number, as Chrome does", () => {
  expect(newer("1.0.10", "1.0.9")).toBe(true);
  expect(newer("1.1", "1.0.9")).toBe(true);
  expect(newer("1.0", "1.0.0")).toBe(false);
  expect(newer("1.0.9", "1.1.0")).toBe(false);
});

test("only a version the store does not have is sent", () => {
  const live = { publishedItemRevisionStatus: rev("PUBLISHED", "1.0.0") };
  expect(nextStep("1.0.0", live).do).toBe("nothing");
  expect(nextStep("1.0.1", live).do).toBe("publish");
});

test("a version in review or waiting in the dashboard is left alone", () => {
  const live = { publishedItemRevisionStatus: rev("PUBLISHED", "1.0.0") };
  expect(nextStep("1.0.2", { ...live, submittedItemRevisionStatus: rev("PENDING_REVIEW", "1.0.1") }).do).toBe("wait");
  expect(nextStep("1.0.1", { submittedItemRevisionStatus: rev("PENDING_REVIEW", "1.0.0") }).do).toBe("wait");
  expect(nextStep("1.0.2", { ...live, submittedItemRevisionStatus: rev("STAGED", "1.0.1") }).do).toBe("wait");
});

test("a rejected version is not sent again, a higher one is", () => {
  const s = { submittedItemRevisionStatus: rev("REJECTED", "1.0.0") };
  expect(nextStep("1.0.0", s).do).toBe("stop");
  expect(nextStep("1.0.1", s).do).toBe("publish");
});

test("nothing is sent before the first submission by hand, or after a takedown", () => {
  expect(nextStep("1.0.0", {}).do).toBe("wait");
  expect(nextStep("1.0.1", { publishedItemRevisionStatus: rev("PUBLISHED", "1.0.0"), takenDown: true }).do).toBe("stop");
});

test("the manifest fits the store's limits and does not ask for the browsing history", () => {
  for (const m of [en, zh]) {
    expect(m.name.message.length).toBeLessThanOrEqual(75);
    expect(m.description.message.length).toBeLessThanOrEqual(132);
  }
  expect(manifest.version).toMatch(/^\d+(\.\d+){0,3}$/);
  expect(manifest.permissions).not.toContain("tabs");
  expect(manifest.permissions).not.toContain("alarms"); // nothing runs while the extension is not in use
  // the store allows one purpose: what the person has installed is none of ours
  expect((manifest as { optional_permissions?: unknown }).optional_permissions).toBeUndefined();
  // access to a website comes with a press of the icon alone
  expect([(manifest as { content_scripts?: unknown }).content_scripts, manifest.host_permissions]).toEqual([undefined, ["__SITE__/*", "https://chromewebstore.google.com/*"]]);
});
