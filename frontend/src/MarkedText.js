import React from 'react';
import { kindOf } from './additives';

const isCode = (word) => /^\D{0,6}\d{3}[a-z]?$/i.test(word);

// Neighbouring codes of one kind, like "(627, 631)", share a single label
function groupMarks(text, marks) {
  const groups = [];
  let at = 0;
  for (const { start, end, category } of Array.isArray(marks) ? marks : []) {
    if (start < at || end > text.length) continue;
    const word = text.slice(start, end);
    const last = groups[groups.length - 1];
    const joins = last && last.category === category && last.codes && isCode(word)
      && /^(?:[\s,&/]|and|or)*$/i.test(text.slice(at, start));
    if (joins) last.marks.push({ start, end });
    else groups.push({ category, codes: isCode(word), marks: [{ start, end }] });
    at = end;
  }
  return groups;
}

// An ingredient list as printed, with each flagged ingredient marked where it stands and named
// in plain words. marks: [{ start, end, category }] from the API (markFlagged in labelAuditor.js).
function MarkedText({ text, marks, className = '' }) {
  const parts = [];
  let at = 0;
  const upTo = (index) => {
    const plain = text.slice(at, index);
    at = index;
    return plain;
  };
  groupMarks(text, marks).forEach((group, i) => {
    const { start: groupStart } = group.marks[0];
    const { end: groupEnd } = group.marks[group.marks.length - 1];
    // Brackets and commas stay on the same line as the word they belong to
    const opening = text.slice(at, groupStart).match(/[([{“"]*$/)[0];
    const closing = text.slice(groupEnd).match(/^[)\]}.,;:”"]*/)[0];
    parts.push(upTo(groupStart - opening.length));
    const { tag } = kindOf(group.category);
    const mark = (
      <span className="lq-mark" style={{ '--i': i }}>
        <span className={group.marks.length > 1 ? undefined : 'lq-mark-single'}>
          {group.marks.map(({ start, end }, n) => (
            <React.Fragment key={start}>
              {n > 0 && text.slice(group.marks[n - 1].end, start)}<mark>{text.slice(start, end)}</mark>
            </React.Fragment>
          ))}
        </span>
        <span className="lq-visually-hidden"> (</span>
        <span className="lq-mark-kind">{group.marks.length > 1 ? `${tag}s` : tag}</span>
        <span className="lq-visually-hidden">)</span>
      </span>
    );
    parts.push(<span key={groupStart} className="lq-mark-unit">{opening}{mark}{closing}</span>);
    at = groupEnd + closing.length;
  });
  parts.push(upTo(text.length));
  return <p className={`lq-print ${className}`}>{parts}</p>;
}

export default MarkedText;
