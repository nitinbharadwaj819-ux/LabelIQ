import React from 'react';

const PACKETS = ['8901491990080', '8901063139190', '8904063206336'];

// A page with nothing on it yet: what it is for, and the button that starts it
export default function EmptyState({ title, children, actions }) {
  return (
    <section className="lq-empty">
      <div className="lq-empty-packets" aria-hidden="true">
        {PACKETS.map((id) => <img key={id} src={`/cutouts/${id}.webp`} alt="" />)}
      </div>
      <div className="lq-empty-words">
        <h2>{title}</h2>
        <p>{children}</p>
        <div className="lq-actions">{actions}</div>
      </div>
    </section>
  );
}
