import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTABLE_PLATFORM_IDS, PLATFORM_CATALOG } from "../src/config/platforms";

test("every collectable platform is an active catalog entry, including YouTube", () => {
  assert.ok(COLLECTABLE_PLATFORM_IDS.includes("youtube"));
  for (const id of COLLECTABLE_PLATFORM_IDS) assert.equal(PLATFORM_CATALOG.find(p => p.id === id)?.tier, "active", id);
});
