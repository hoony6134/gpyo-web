import { Fragment, type ReactNode } from 'react';

import { Link } from '@tanstack/react-router';

import { BackLink, PageTitle, VoterShell } from '@/common/components';

import openSource from '../content/open-source.md?raw';
import privacy from '../content/privacy.md?raw';
import terms from '../content/terms.md?raw';

const docs = {
  terms: { title: '이용약관', body: terms, other: { to: '/privacy', label: '개인정보처리방침' } },
  privacy: { title: '개인정보처리방침', body: privacy, other: { to: '/terms', label: '이용약관' } },
  'open-source': {
    title: '오픈소스',
    body: openSource,
    other: { to: '/privacy', label: '개인정보처리방침' },
  },
} as const;

type Block =
  | { kind: 'h2'; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'ul' | 'ol'; items: { text: string; depth: number }[] }
  | { kind: 'table'; head: string[]; rows: string[][] };

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());

/** 약관 문서에 쓰는 만큼만 읽는다: 제목(##), 문단, 목록(-, 1.), 표, 굵게(**). */
export function parse(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (line.startsWith('## ')) {
      blocks.push({ kind: 'h2', text: line.slice(3) });
    } else if (line.startsWith('|')) {
      const table = [];
      for (; i < lines.length && lines[i].startsWith('|'); i++) table.push(cells(lines[i]));
      i--;
      blocks.push({ kind: 'table', head: table[0], rows: table.slice(2) });
    } else if (/^\s*(-|\d+\.) /.test(line)) {
      const kind = /^\s*-/.test(line) ? 'ul' : 'ol';
      const items = [];
      for (; i < lines.length && /^\s*(-|\d+\.) /.test(lines[i]); i++) {
        const m = /^(\s*)(?:-|\d+\.) (.*)$/.exec(lines[i])!;
        items.push({ text: m[2], depth: m[1].length > 0 ? 1 : 0 });
      }
      i--;
      blocks.push({ kind, items });
    } else {
      blocks.push({ kind: 'p', text: line });
    }
  }
  return blocks;
}

function inline(text: string): ReactNode {
  return text.split(/(\*\*.+?\*\*|\[[^\]]+\]\([^)]+\))/g).map((part, i) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link)
      return (
        <a key={i} href={link[2]} target="_blank" rel="noreferrer" className="text-accent">
          {link[1]}
        </a>
      );
    if (part.startsWith('**'))
      return (
        <strong key={i} className="text-ink font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function BlockView({ block }: { block: Block }) {
  if (block.kind === 'h2')
    return <h2 className="m-0 mt-9 text-[17px] leading-6 font-bold">{block.text}</h2>;
  if (block.kind === 'p') return <p className="m-0 mt-3">{inline(block.text)}</p>;
  if (block.kind === 'table')
    return (
      <div className="border-line mt-3 flex flex-col rounded-xl border">
        {block.rows.map((row, r) => (
          <dl key={r} className="border-line m-0 px-4 py-3 not-first:border-t">
            {row.map((cell, c) => (
              <div key={c} className="flex gap-3 py-0.5">
                <dt className="text-ink-2 w-[72px] shrink-0 text-[13px] font-semibold">
                  {block.head[c]}
                </dt>
                <dd className="m-0 min-w-0 flex-1">{inline(cell)}</dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    );
  const List = block.kind;
  return (
    <List className={`m-0 mt-3 pl-5 ${block.kind === 'ul' ? 'list-disc' : 'list-decimal'}`}>
      {block.items.map((item, i) => (
        <li key={i} className={item.depth ? 'ml-4 list-[circle]' : 'mt-1.5'}>
          {inline(item.text)}
        </li>
      ))}
    </List>
  );
}

export function LegalPage({ doc }: LegalPage.Props) {
  const { title, body, other } = docs[doc];
  return (
    <VoterShell as="main">
      <BackLink to="/" />
      <PageTitle className="mt-2">{title}</PageTitle>
      <div className="text-ink-2 mt-2 text-[15px] leading-6 break-keep">
        {parse(body).map((block, i) => (
          <BlockView key={i} block={block} />
        ))}
      </div>
      <Link to={other.to} className="text-accent mt-10 text-[15px] font-semibold no-underline">
        {other.label} 보기
      </Link>
    </VoterShell>
  );
}

export namespace LegalPage {
  export type Props = { doc: keyof typeof docs };
}
