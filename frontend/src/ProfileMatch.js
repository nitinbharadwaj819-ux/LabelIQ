import React from 'react';

const ICONS = { avoid: '✕', may: '!', unknown: '?', fits: '✓' };
const list = (items) => items.map((i) => i.name).join(', ');

function summary({ status, contains, may }) {
  if (status === 'avoid') return `Contains ${list(contains)}`;
  if (status === 'may') return `May contain ${list(may)}`;
  if (status === 'fits') return 'Nothing you avoid found';
  return 'Can’t check: no ingredient list';
}

// One line for product cards. match comes from matchProfile(); null shows nothing.
export function ProfileBadge({ match, text }) {
  if (!match) return null;
  return (
    <span className={`lq-profile-badge lq-profile-${match.status}`}>
      <span aria-hidden="true">{ICONS[match.status]}</span> {text || summary(match)}
    </span>
  );
}

function source({ name, found }) {
  if (!found) return 'Listed on Open Food Facts';
  return found === name ? 'In the ingredient list' : `Found: ${found}`;
}

function Findings({ title, items }) {
  if (items.length === 0) return null;
  return items.map((item) => (
    <li key={item.key}>
      <strong>{title} {item.name}</strong>
      <span className="lq-profile-found">{source(item)}</span>
    </li>
  ));
}

// The full result for a product pop-up or a label scan, with the wording each match came from
export function ProfilePanel({ match, onEdit, scanned = false }) {
  if (!match) {
    return (
      <button type="button" className="lq-profile-setup" onClick={onEdit}>
        <strong>Avoiding something?</strong> Set up your food profile to check for milk, nuts, palm oil and more →
      </button>
    );
  }
  return (
    <section className={`lq-profile-panel lq-profile-${match.status}`} aria-label="My food profile">
      <div className="lq-profile-panel-head">
        <h3>My food profile</h3>
        <button type="button" className="lq-report-link" onClick={onEdit}>Edit</button>
      </div>
      {match.status === 'fits' || match.status === 'unknown' ? (
        <p>
          <span aria-hidden="true">{ICONS[match.status]}</span>{' '}
          {match.status === 'unknown'
            ? 'We can’t check this product because we don’t have a readable ingredient list. Scan the label on the packet instead.'
            : `Nothing you avoid was found in ${scanned ? 'this text' : 'the ingredient list'}.`}
        </p>
      ) : (
        <ul>
          <Findings title="Contains" items={match.contains} />
          <Findings title="May contain" items={match.may} />
        </ul>
      )}
      {!match.checked && match.status !== 'unknown' && (
        <p>We don’t have a readable ingredient list, so there may be more.</p>
      )}
      <p className="lq-profile-note">
        {scanned ? 'A blurry photo can hide words. ' : ''}Always read the packet if you have an allergy.
      </p>
    </section>
  );
}
