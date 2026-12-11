import assert from "node:assert/strict";
import { test } from "node:test";
import type { Topic } from "./copy.ts";
import { fold, highlight, keywordHits, matches, pieces, terms } from "./search.ts";

const topic: Topic = {
  id: "transfers",
  title: "Giroconti tra i tuoi conti",
  keywords: ["IBAN", "transfer"],
  blocks: [{ p: "Tocca **Nuovo movimento**. Perché resta fuori dai totali?" }, { steps: ["Scegli il conto"] }],
};

test("fold ignores case and accents", () => {
  assert.equal(fold("Perché È"), "perche e");
});

test("terms drops one-letter words", () => {
  assert.deepEqual(terms("  a Giro  b conto "), ["giro", "conto"]);
});

test("matches needs every term, in text or keywords", () => {
  assert.ok(matches(topic, terms("perche giroconti")));
  assert.ok(matches(topic, terms("iban")));
  assert.ok(matches(topic, terms("nuovo movimento")), "bold markers don't split words");
  assert.ok(!matches(topic, terms("giroconti budget")));
});

test("keywordHits names the keyword only when no visible word matched", () => {
  assert.deepEqual(keywordHits(topic, terms("iban")), ["IBAN"]);
  assert.deepEqual(keywordHits(topic, terms("conto")), []);
});

test("highlight marks accented letters whole and merges overlaps", () => {
  assert.deepEqual(highlight("Perché no", terms("perche")), [{ text: "Perché", hit: true }, { text: " no", hit: false }]);
  assert.deepEqual(highlight("contocon", terms("conto oco")), [{ text: "contoco", hit: true }, { text: "n", hit: false }]);
  assert.deepEqual(highlight("abc", []), [{ text: "abc", hit: false }]);
});

test("pieces splits bold labels", () => {
  assert.deepEqual(pieces("Tap **Add** now"), [
    { text: "Tap ", strong: false }, { text: "Add", strong: true }, { text: " now", strong: false },
  ]);
});
