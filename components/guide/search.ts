import type { Block, Topic } from "./copy";

/** Folds case and accents, so "Perché" matches "perche". */
export function fold(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Search terms: words of at least two characters, folded. Shorter queries don't filter. */
export function terms(query: string) {
  return fold(query).split(/\s+/).filter((term) => term.length >= 2);
}

/** `**label**` marks a UI label: odd pieces are bold. */
export function pieces(text: string) {
  return text.split("**").map((part, index) => ({ text: part, strong: index % 2 === 1 })).filter((part) => part.text);
}

const plain = (text: string) => text.replaceAll("**", "");
const blockText = (block: Block) => ("p" in block ? block.p : "tip" in block ? block.tip : block.steps.join(" "));

/** The text a reader sees: title and every block, without the bold markers. */
export function visibleText(topic: Topic) {
  return fold([topic.title, ...topic.blocks.map(blockText)].map(plain).join(" "));
}

/** Every term must appear in the visible text or in a keyword. */
export function matches(topic: Topic, query: string[]) {
  const haystack = `${visibleText(topic)} ${fold(topic.keywords.join(" "))}`;
  return query.every((term) => haystack.includes(term));
}

/** Keywords that explain a hit no visible word accounts for, so the reader sees why the topic is listed. */
export function keywordHits(topic: Topic, query: string[]) {
  const text = visibleText(topic);
  const hidden = query.filter((term) => !text.includes(term));
  return topic.keywords.filter((keyword) => hidden.some((term) => fold(keyword).includes(term)));
}

/**
 * Splits text into plain and highlighted parts. Matching runs on the folded text; each folded character
 * keeps the range of the original character it came from, so accented letters are marked whole.
 */
export function highlight(text: string, query: string[]) {
  if (query.length === 0) return [{ text, hit: false }];
  let folded = "";
  const from: number[] = [];
  const to: number[] = [];
  let index = 0;
  for (const char of text) {
    for (const unit of fold(char)) {
      folded += unit;
      from.push(index);
      to.push(index + char.length);
    }
    index += char.length;
  }

  const marked = new Array<boolean>(text.length).fill(false);
  for (const term of query) {
    for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + 1)) {
      for (let i = from[at]; i < to[at + term.length - 1]; i++) marked[i] = true;
    }
  }

  const parts: { text: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = parts.at(-1);
    if (last && last.hit === marked[i]) last.text += text[i];
    else parts.push({ text: text[i], hit: marked[i] });
  }
  return parts;
}
