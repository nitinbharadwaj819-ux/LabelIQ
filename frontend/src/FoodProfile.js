import React, { useEffect } from 'react';
import { PROFILE_GROUPS } from './profile';
import { ProfileBadge } from './ProfileMatch';

const RESULTS = [
  { status: 'avoid', text: 'Contains milk', meaning: 'It is in the ingredient list or allergen statement.' },
  { status: 'may', text: 'May contain nuts', meaning: 'The label warns of traces, names it only as a flavour, or lists something usually made from it.' },
  { status: 'unknown', text: 'Can’t check', meaning: 'We have no readable ingredient list, so scan the packet’s label instead.' },
  { status: 'fits', text: 'Nothing you avoid found', meaning: 'We read the ingredient list and none of your picks were in it.' }
];

function FoodProfile({ profile, onChange, onShowFits, onBack }) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const toggle = (key) => onChange(profile.includes(key) ? profile.filter((k) => k !== key) : [...profile, key]);

  return (
    <article className="lq-about">
      <button type="button" className="lq-report-link lq-about-back" onClick={onBack}>
        ← Back to catalog
      </button>

      <h1>My food profile</h1>
      <p className="lq-about-lead">
        Pick what you avoid. Every product, barcode and label scan will then tell you whether it contains any of it.
      </p>

      {PROFILE_GROUPS.map((group) => (
        <fieldset key={group.title} className="lq-profile-group">
          <legend>{group.title}</legend>
          <div className="lq-profile-options">
            {group.options.map((option) => {
              const on = profile.includes(option.key);
              return (
                <label key={option.key} className={`lq-profile-option ${on ? 'is-on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(option.key)} />
                  <span>
                    {option.label}
                    {option.hint && <span className="lq-profile-hint">{option.hint}</span>}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}

      <p className="lq-profile-saved" role="status">
        {profile.length === 0 ? 'Nothing picked yet.' : `Avoiding ${profile.length} ${profile.length === 1 ? 'thing' : 'things'}. Saved on this device.`}
      </p>
      <div className="lq-report-actions">
        <button type="button" className="lq-btn-primary" onClick={onShowFits} disabled={profile.length === 0}>
          Show products that fit
        </button>
        <button type="button" className="lq-btn-secondary" onClick={() => onChange([])} disabled={profile.length === 0}>
          Clear profile
        </button>
      </div>

      <section>
        <h2>What you’ll see on products</h2>
        <ul className="lq-profile-results">
          {RESULTS.map((r) => (
            <li key={r.status}>
              <ProfileBadge match={r} text={r.text} />
              <span>{r.meaning}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>If you have a food allergy</h2>
        <p>
          <strong>Always read the packet.</strong> LabelIQ can miss an allergen: ingredient lists are typed in by
          volunteers or read from photos, recipes change, and only English wording is checked.
        </p>
      </section>

      <section>
        <h2>Your privacy</h2>
        <p>
          Your profile is saved only in this browser, with no account. When LabelIQ looks for products that fit, it
          sends your picks with that search and doesn’t store them.
        </p>
      </section>
    </article>
  );
}

export default FoodProfile;
