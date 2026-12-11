import assert from "node:assert/strict";
import { test } from "node:test";
import { guideCopy, topicFor, topicForPath } from "./copy.ts";

const ids = (locale: "en" | "it") => guideCopy[locale].chapters.map((chapter) => [chapter.id, chapter.topics.map((topic) => topic.id)]);
const topics = (locale: "en" | "it") => guideCopy[locale].chapters.flatMap((chapter) => chapter.topics);

test("English and Italian have the same chapters and topics, in the same order", () => {
  assert.deepEqual(ids("it"), ids("en"));
});

test("anchors are unique (chapters render as #chapter-<id>, topics as #<id>)", () => {
  const all = guideCopy.en.chapters.flatMap((chapter) => [`chapter-${chapter.id}`, ...chapter.topics.map((topic) => topic.id)]);
  assert.equal(new Set(all).size, all.length);
});

test("every app section and deeper page opens an existing topic", () => {
  const known = new Set(topics("en").map((topic) => topic.id));
  for (const id of [...Object.values(topicFor), ...Object.values(topicForPath)]) assert.ok(known.has(id), id);
});

test("every topic has keywords, a mock it can render and balanced bold markers", () => {
  for (const locale of ["en", "it"] as const) {
    for (const topic of topics(locale)) {
      assert.ok(topic.keywords.length > 0, `${locale} ${topic.id} keywords`);
      const text = JSON.stringify(topic.blocks);
      assert.equal(text.split("**").length % 2, 1, `${locale} ${topic.id} has an odd number of **`);
    }
    assert.deepEqual(topics(locale).map((topic) => topic.mock ?? null), topics("en").map((topic) => topic.mock ?? null));
  }
});
