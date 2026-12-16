import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { decryptBackup, encryptBackup } from "./backup-crypto.ts";

const phrase = "synthetic backup phrase è";
const data = new TextEncoder().encode(JSON.stringify({ description: "Synthetic text à", version: 7 }));

test("the standalone HTML tool opens app exports offline and rejects wrong keys and tampering", async () => {
  const html = readFileSync(new URL("../public/getstead-unlock.html", import.meta.url), "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  const unlock = runInNewContext(script + "\nunlock", { crypto, TextEncoder });
  const file = await encryptBackup(data, phrase);
  assert.deepEqual(new Uint8Array(await unlock(file, phrase)), data);
  await assert.rejects(unlock(file, "wrong"));
  file[file.length - 1] ^= 1;
  await assert.rejects(unlock(file, phrase));
});

test("backup encryption randomizes each file and restores exact UTF-8 bytes", async () => {
  const file = await encryptBackup(data, phrase);
  assert.notDeepEqual(file, await encryptBackup(data, phrase));
  assert.equal(Buffer.from(file).includes("Synthetic text"), false);
  assert.deepEqual(new Uint8Array(await decryptBackup(file.buffer, phrase)), data);
});

test("wrong passphrases, truncation and edits to metadata, payload or tag fail closed", async () => {
  const file = await encryptBackup(data, phrase);
  await assert.rejects(decryptBackup(file.buffer, phrase + "!"));
  await assert.rejects(decryptBackup(file.slice(0, 10).buffer, phrase));
  for (const index of [0, 10, 40, file.length - 1]) {
    const changed = file.slice();
    changed[index] ^= 1;
    await assert.rejects(decryptBackup(changed.buffer, phrase));
  }
});
