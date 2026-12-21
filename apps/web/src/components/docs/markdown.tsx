import type { Token, Tokens } from "marked";
import Link from "next/link";
import type { ReactNode } from "react";
import { type DocPage, type DocVersion, headingId, referenceEntry, resolveLink } from "@/lib/docs/library";
import { pageHref } from "@/lib/docs/versions";
import { CodeBlock } from "./code-block";
import { Scroller } from "./scroller";

interface Place {
  version: DocVersion;
  page: DocPage;
  /** The heading the text is under, so an entry doesn't link to itself. */
  section?: string;
}

const LINK = "rounded-xs text-accent-text underline underline-offset-2 hover:text-text-1";

/** A docs page's Markdown, drawn with the site's own components. Raw HTML other than comments fails the build. */
export function Markdown({ version, page }: { version: DocVersion; page: DocPage }) {
  let section: string | undefined;
  return page.tokens.map((token, i) => {
    if (token.type === "heading") section = headingId(token as Tokens.Heading);
    return <Block key={i} token={token} place={{ version, page, ...(section ? { section } : {}) }} first={i === firstText(page)} />;
  });
}

const firstText = (page: DocPage) => page.tokens.findIndex((token) => token.type === "paragraph");

function Block({ token, place, first = false }: { token: Token; place: Place; first?: boolean }): ReactNode {
  switch (token.type) {
    case "space":
      return null;
    case "html":
      if (/^<!--[\s\S]*-->\s*$/.test(token.raw)) return null;
      break;
    case "heading": {
      const heading = token as Tokens.Heading;
      const id = headingId(heading);
      const content = <Inline tokens={heading.tokens} place={place} plainCode />;
      return heading.depth === 2 ? (
        <h2 id={id} className="mt-8 scroll-mt-24 text-title text-balance text-text-1">
          {content}
        </h2>
      ) : (
        <h3 id={id} className="mt-4 scroll-mt-24 text-lg font-semibold text-text-1">
          {content}
        </h3>
      );
    }
    case "paragraph":
      return (
        <p className={first ? "text-lead text-text-2" : "text-body-m text-text-2"}>
          <Inline tokens={(token as Tokens.Paragraph).tokens} place={place} />
        </p>
      );
    case "blockquote":
      return (
        <div role="note" className="flex flex-col gap-3 rounded-lg bg-bg-well px-4 py-3">
          {(token as Tokens.Blockquote).tokens.map((child, i) => (
            <Block key={i} token={child} place={place} />
          ))}
        </div>
      );
    case "list": {
      const list = token as Tokens.List;
      const List = list.ordered ? "ol" : "ul";
      return (
        <List className={`flex flex-col gap-2 pl-5 text-body-m text-text-2 marker:text-text-3 ${list.ordered ? "list-decimal" : "list-disc"}`}>
          {list.items.map((item, i) => (
            <li key={i} className="pl-1">
              {item.tokens.map((child, j) =>
                child.type === "text" ? <Inline key={j} tokens={(child as Tokens.Text).tokens ?? [child]} place={place} /> : <Block key={j} token={child} place={place} />,
              )}
            </li>
          ))}
        </List>
      );
    }
    case "code": {
      const code = token as Tokens.Code;
      return <CodeBlock code={code.text} lang={code.lang ?? ""} />;
    }
    case "table": {
      const table = token as Tokens.Table;
      return (
        <Scroller label="Table">
          <table className="w-full border-collapse text-left text-body-m text-text-2">
            <thead>
              <tr className="border-b border-line-2">
                {table.header.map((cell, i) => (
                  <th key={i} scope="col" className="py-2 pr-4 text-sm font-medium text-text-3 last:pr-0">
                    <Inline tokens={cell.tokens} place={place} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, i) => (
                <tr key={i} className="border-b border-line-1">
                  {row.map((cell, j) => (
                    <td key={j} className="py-2.5 pr-4 align-top last:pr-0">
                      <Inline tokens={cell.tokens} place={place} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Scroller>
      );
    }
  }
  throw new Error(`${place.page.slug}.md uses Markdown the docs don't draw: ${token.type} (${token.raw.slice(0, 60)}).`);
}

function Inline({ tokens, place, plainCode = false }: { tokens: Token[]; place: Place; plainCode?: boolean }): ReactNode {
  return tokens.map((token, i) => {
    switch (token.type) {
      case "text":
      case "escape":
        return token.text;
      case "strong":
        return (
          <strong key={i} className="font-semibold text-text-1">
            <Inline tokens={(token as Tokens.Strong).tokens} place={place} />
          </strong>
        );
      case "codespan": {
        if (plainCode) {
          return (
            <code key={i} className="font-mono">
              {token.text}
            </code>
          );
        }
        const code = (
          // Short code stays on one line; only long code may break, so it can't push the page wider.
          <code
            key={i}
            className={`rounded-xs bg-bg-well px-1 py-0.5 font-mono text-mono-sm text-text-1 ${token.text.length > 24 ? "break-words" : "whitespace-nowrap"}`}
          >
            {token.text}
          </code>
        );
        const entry = referenceEntry(place.version, token.text);
        if (!entry || (entry.page === place.page && entry.id === place.section)) return code;
        return (
          <Link key={i} href={pageHref(place.version.id, entry.page.slug, entry.id)} prefetch={false} className={LINK}>
            {code}
          </Link>
        );
      }
      case "link": {
        const link = token as Tokens.Link;
        const href = resolveLink(place.version, place.page, link.href);
        const content = <Inline tokens={link.tokens} place={place} />;
        return href.startsWith("https://") ? (
          <a key={i} href={href} className={LINK}>
            {content}
          </a>
        ) : (
          <Link key={i} href={href} prefetch={false} className={LINK}>
            {content}
          </Link>
        );
      }
    }
    throw new Error(`${place.page.slug}.md uses Markdown the docs don't draw: ${token.type} (${token.raw}).`);
  });
}
