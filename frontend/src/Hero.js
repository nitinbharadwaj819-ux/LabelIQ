import React, { useState } from 'react';
import MarkedText from './MarkedText';
import { GradeTile, flagText } from './foodScores';
import catalogCopy from './heroExamples.json';

const cutout = (id) => `/cutouts/${id}.webp`;

// Every visit opens on one of the most flagged products (grade F), never the same one twice in a row.
// The better-graded packets stay next to it, to compare.
function pickExamples() {
  const mostFlagged = catalogCopy.filter((item) => item.grade === 'F');
  const others = catalogCopy.filter((item) => item.grade !== 'F');
  let last = null;
  try {
    last = localStorage.getItem('lq-hero');
  } catch {
    // private browsing: any of them will do
  }
  const choices = mostFlagged.filter((item) => item.product_id !== last);
  const opener = choices[Math.floor(Math.random() * choices.length)];
  try {
    localStorage.setItem('lq-hero', opener.product_id);
  } catch {
    // not remembered, so the next visit might repeat it
  }
  return [opener, ...others];
}

const examples = pickExamples(); // once per page load, so it stays put while moving around the site

// Real packets to flip over: the front as a shop shows it, the back with its small print marked.
// heroExamples.json is a copy of the catalog entries, so it shows at once even while the free server
// is waking up; backend/marks.test.js checks that it still matches.
function Hero({ onScan, onHowWeGrade, onOpen }) {
  const [picked, setPicked] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const example = examples[picked];

  const pick = (index) => {
    setPicked(index);
    setFlipped(false);
  };

  return (
    <section className="lq-hero">
      <div className="lq-wrap lq-hero-inner">
        <div className="lq-hero-words">
          <h1>Flip before you bite</h1>
          <p>
            LabelIQ reads the small print on 1,500+ packaged foods sold in India and marks the added sugars,
            palm oil, synthetic colours and other additives.
          </p>
          <div className="lq-hero-actions">
            <button type="button" className="lq-btn-primary" onClick={onScan}>Scan a packet</button>
            <button type="button" className="lq-link" onClick={onHowWeGrade}>How we grade</button>
          </div>
        </div>

        <div className="lq-stage">
          <div className={`lq-flip ${flipped ? 'is-flipped' : ''}`} key={example.product_id}>
            <div className="lq-flip-front" inert={flipped} onClick={() => setFlipped(true)}>
              <img src={cutout(example.product_id)} alt={`Packet of ${example.name}`} />
              <p className="lq-sticker">
                <GradeTile grade={example.grade} large />
                <strong>{flagText(true, example.flag_count)}</strong>
              </p>
            </div>
            <div className="lq-flip-back" inert={!flipped}>
              <h2>{example.name}</h2>
              {flipped
                ? <MarkedText text={example.text} marks={example.marks} className="lq-hero-print" />
                : <p className="lq-print">{example.text}</p>}
              <button type="button" className="lq-link" onClick={() => onOpen(example.product_id)}>See the full result</button>
            </div>
          </div>

          <div className="lq-stage-controls">
            <button type="button" className="lq-btn-primary" onClick={() => setFlipped(!flipped)}>
              {flipped ? 'Flip it back' : 'Flip the packet'}
            </button>
            <div className="lq-picker" role="group" aria-label="Choose a packet to flip">
              {examples.map((item, index) => (
                <button
                  key={item.product_id}
                  type="button"
                  aria-label={item.name}
                  aria-pressed={index === picked}
                  onClick={() => pick(index)}
                >
                  <img src={cutout(item.product_id)} alt="" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default Hero;
