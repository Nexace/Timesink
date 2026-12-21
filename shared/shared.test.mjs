import assert from "node:assert/strict";
import { createRng, rngFromSnapshot, hashSeed, dailySeedKey, isStreakActive } from "./rng.js";
import { exportCode, importCode, nsKey, createStore, createPrefStore, saveSlot, loadSlot, wipeSlot } from "./save.js";
import * as audio from "./audio.js";
import * as sound from "./sound.js";

let passed = 0;
let failed = 0;

function t(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${err.message}`);
  }
}

console.log("shared module tests\n");

t("rng is deterministic per seed", () => {
  const a = createRng(123);
  const b = createRng(123);
  for (let i = 0; i < 20; i += 1) assert.equal(a.next(), b.next());
});

t("rng snapshot restores state exactly", () => {
  const a = createRng(99);
  for (let i = 0; i < 50; i += 1) a.next();
  const snap = a.snapshot();
  const b = rngFromSnapshot(snap);
  for (let i = 0; i < 20; i += 1) assert.equal(a.next(), b.next());
});

t("rng rejects invalid snapshots", () => {
  assert.throws(() => rngFromSnapshot(null), RangeError);
  assert.throws(() => rngFromSnapshot({ seed: 1, calls: -1 }), RangeError);
  assert.throws(() => rngFromSnapshot({ seed: 1, calls: 1.5 }), RangeError);
  assert.throws(() => rngFromSnapshot({ seed: 1, calls: 99999999 }), RangeError);
});

t("rng helpers handle bad input", () => {
  const r = createRng(7);
  assert.equal(r.pick([]), undefined);
  assert.equal(r.pick(null), undefined);
  assert.equal(r.weighted([]), null);
  assert.equal(r.weighted([{ id: "a" }]), "a");
  assert.equal(r.chance(0), false);
  assert.equal(r.chance(1), true);
  assert.equal(r.chance(NaN), false);
  assert.deepEqual(r.shuffle(null), []);
  assert.equal(hashSeed(null), hashSeed(""));
});

t("daily keys are UTC calendar days", () => {
  const d = new Date(Date.UTC(2026, 8, 17, 23, 59));
  assert.equal(dailySeedKey(d), "2026-09-17");
});

t("isStreakActive validates current, yesterday, and lapsed days", () => {
  const now = new Date(Date.UTC(2026, 8, 20, 12, 0)); // 2026-09-20
  assert.equal(isStreakActive("2026-09-20", now), true); // Played today
  assert.equal(isStreakActive("2026-09-19", now), true); // Played yesterday
  assert.equal(isStreakActive("2026-09-18", now), false); // Lapsed (2 days ago)
  assert.equal(isStreakActive("", now), false);
  assert.equal(isStreakActive(null, now), false);
});


t("export/import round-trips with whitespace", () => {
  const data = { version: 1, sol: 42, name: "héllo wörld" };
  const code = exportCode(data);
  assert.ok(code && !code.includes(" "));
  const broken = code.slice(0, 20) + "\n  " + code.slice(20, 40) + "\r\n" + code.slice(40);
  assert.deepEqual(importCode(broken), data);
  assert.equal(importCode(""), null);
  assert.equal(importCode("!!!"), null);
  assert.equal(importCode("   "), null);
});

t("save.js unified storage interface exposes slots, stores, and prefs", () => {
  assert.equal(nsKey("mars", "save"), "timesink:mars:save");
  const pref = createPrefStore("test-ns");
  assert.equal(pref.get("flag", false), false);
  assert.equal(pref.toggle("flag", false), true);
  assert.equal(pref.get("flag", false), true);
  const st = createStore("test-ns", { version: 2 });
  assert.equal(st.key, "timesink:test-ns:save");
  assert.equal(st.load("fallback"), "fallback");
  assert.equal(typeof saveSlot, "function");
  assert.equal(typeof loadSlot, "function");
  assert.equal(typeof wipeSlot, "function");
});

t("audio.js re-exports sound.js bindings identically without circular imports", () => {
  for (const name of ["sfx", "isSoundEnabled", "setSoundEnabled", "getVolume", "setVolume", "onSoundStateChange"]) {
    assert.strictEqual(audio[name], sound[name], `audio.${name} should be identical to sound.${name}`);
  }
  const prevEnabled = audio.isSoundEnabled();
  const prevVol = audio.getVolume();
  let seen = null;
  const unsub = audio.onSoundStateChange((on) => { seen = on; });
  audio.setSoundEnabled(false);
  assert.equal(audio.isSoundEnabled(), false);
  assert.equal(seen, false);
  audio.setVolume(0.5);
  assert.equal(audio.getVolume(), 0.5);
  unsub();
  audio.setSoundEnabled(prevEnabled);
  audio.setVolume(prevVol);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
