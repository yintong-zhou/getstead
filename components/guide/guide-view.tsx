"use client";

import { Fragment, useDeferredValue, useState, type ReactNode } from "react";
import type { Locale } from "@/server/locale";
import { guideCopy, type Block, type Chapter, type MockName } from "./copy";
import { highlight, keywordHits, matches, pieces, terms } from "./search";

/** The guide's contents and search. Every topic is rendered on the server too, so the page reads without JavaScript. */
export function GuideView({ locale, mocks }: { locale: Locale; mocks: Record<MockName, ReactNode> }) {
  const copy = guideCopy[locale];
  const [query, setQuery] = useState("");
  const words = terms(useDeferredValue(query));
  const searching = words.length > 0;
  const chapters: Chapter[] = searching
    ? copy.chapters.map((chapter) => ({ ...chapter, topics: chapter.topics.filter((topic) => matches(topic, words)) })).filter((chapter) => chapter.topics.length > 0)
    : copy.chapters;
  const count = chapters.reduce((sum, chapter) => sum + chapter.topics.length, 0);

  // Bold labels first, then the search highlight inside each piece, so a <mark> never straddles a label.
  const text = (value: string) => pieces(value).map((piece, index) => {
    const parts = highlight(piece.text, words).map((part, at) => (part.hit ? <mark key={at}>{part.text}</mark> : <Fragment key={at}>{part.text}</Fragment>));
    return piece.strong ? <strong key={index}>{parts}</strong> : <Fragment key={index}>{parts}</Fragment>;
  });
  const block = (item: Block, index: number) => {
    if ("steps" in item) return <ol key={index} className="docs-steps">{item.steps.map((step) => <li key={step}>{text(step)}</li>)}</ol>;
    if ("tip" in item) return <p key={index} className="docs-tip">{text(item.tip)}</p>;
    return <p key={index}>{text(item.p)}</p>;
  };
  const index = <ol className="docs-index-list">
    {chapters.map((chapter) => <li key={chapter.id}>
      <a href={`#chapter-${chapter.id}`}>{chapter.title}</a>
      <ol>{chapter.topics.map((topic) => <li key={topic.id}><a href={`#${topic.id}`}>{topic.title}</a></li>)}</ol>
    </li>)}
  </ol>;

  return <div className="landing-wrap docs-layout">
    <aside className="docs-aside">
      <nav aria-label={copy.contents}>
        <h2 className="docs-index-title">{copy.contents}</h2>
        {index}
      </nav>
    </aside>

    <div className="docs-main">
      <h1>{copy.title}</h1>
      <p className="landing-lead">{copy.lead}</p>

      <div className="docs-search" role="search">
        <label htmlFor="docs-search">{copy.searchLabel}</label>
        <input id="docs-search" className="docs-field" type="search" value={query} placeholder={copy.searchPlaceholder}
          autoComplete="off" spellCheck={false} onChange={(event) => setQuery(event.target.value)} />
        <p className="docs-status" aria-live="polite">{searching ? (count > 0 ? copy.results(count) : copy.noResults) : ""}</p>
      </div>

      {count > 0 && <details className="docs-index-mobile">
        <summary>{copy.contents}</summary>
        {index}
      </details>}

      {searching && count === 0 && <div className="docs-empty">
        <button type="button" className="landing-button landing-button-quiet" onClick={() => setQuery("")}>{copy.clear}</button>
      </div>}

      {chapters.map((chapter) => <section key={chapter.id} id={`chapter-${chapter.id}`} className="docs-chapter" aria-labelledby={`chapter-${chapter.id}-title`}>
        <h2 id={`chapter-${chapter.id}-title`}>{chapter.title}</h2>
        {chapter.topics.map((topic) => {
          const hits = searching ? keywordHits(topic, words) : [];
          return <article key={topic.id} id={topic.id} className="docs-topic" aria-labelledby={`${topic.id}-title`}>
            <h3 id={`${topic.id}-title`}>{text(topic.title)}</h3>
            {hits.length > 0 && <p className="docs-found">{copy.foundBy}: {hits.join(", ")}</p>}
            {topic.blocks.map(block)}
            {topic.mock && !searching && <figure className="docs-mock">
              {mocks[topic.mock]}
              <figcaption>{copy.example}</figcaption>
            </figure>}
          </article>;
        })}
      </section>)}
    </div>
  </div>;
}
