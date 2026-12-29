import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { NOVA_GROUPS, GradeTile } from './foodScores';
import { kindOf } from './additives';

const GRADES = [
  { grade: 'A', rule: 'No tracked additives found' },
  { grade: 'B', rule: '1 tracked additive' },
  { grade: 'C', rule: '2 tracked additives' },
  { grade: 'D', rule: '3–4 tracked additives' },
  { grade: 'F', rule: '5 or more tracked additives' },
  { grade: '?', rule: 'Not graded: no readable English ingredient list' }
];

function HowWeGrade({ onBack }) {
  const [rules, setRules] = useState([]);
  const [rulesError, setRulesError] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    const controller = new AbortController();
    axios
      .get('/api/rules', { signal: controller.signal, timeout: 70000 })
      .then((res) => setRules(Array.isArray(res.data) ? res.data : []))
      .catch((err) => {
        if (err.code !== 'ERR_CANCELED') setRulesError(true);
      });
    return () => controller.abort();
  }, []);

  const byCategory = rules.reduce((groups, rule) => {
    (groups[rule.category] = groups[rule.category] || []).push(rule);
    return groups;
  }, {});

  return (
    <article className="lq-wrap lq-page lq-reading-page">
      <button type="button" className="lq-link" onClick={onBack}>Back to catalog</button>
      <h1 className="lq-page-title">How we grade</h1>
      <p className="lq-lead">
        LabelIQ reads a product’s ingredient list and counts how many ingredients from a fixed list of
        added sugars, refined fats, synthetic colours, preservatives, flavour enhancers, artificial
        sweeteners and emulsifiers it contains. The label scanner and the catalog use exactly the same rules.
      </p>

      <section>
        <h2>The additive grade</h2>
        <ul className="lq-grade-key">
          {GRADES.map((g) => (
            <li key={g.grade}>
              <GradeTile grade={g.grade} />
              {g.rule}
            </li>
          ))}
        </ul>
        <p>
          All added sugars together count as <strong>one</strong>: a biscuit with sugar, liquid glucose and invert
          syrup counts 1 for sugar, not 3. Each sugar is still listed in the product pop-up.
        </p>
        <p>
          <strong>An A is not the same as healthy.</strong> A product can have no tracked additives and still be
          high in sugar, salt or fat, so we show those levels and the Nutri-Score next to the additive grade.
        </p>
        <p>
          The grade counts additives; it is <strong>not</strong> a safety rating. Every additive on the list is
          permitted by FSSAI, and the grade does not consider how much of each is used.
        </p>
        <p>
          <strong>My basket</strong> gets a grade on the same scale: the average number of tracked additives per
          product, rounded to the nearest whole number. Products without an ingredient list aren’t counted.
        </p>
      </section>

      <section>
        <h2>Sugar, fat and salt</h2>
        <p>
          When Open Food Facts has the figures from the nutrition table, we show sugar in teaspoons (4 g each) and
          whether the product is high in sugar, saturated fat or salt. India is still working on its own warning
          label for packets, so for now “high” uses the{' '}
          <a href="https://www.gov.scot/publications/supporting-healthy-choices-framework-voluntary-action/pages/13/" target="_blank" rel="noreferrer">limits
          from the UK’s traffic light labels</a>:
        </p>
        <ul>
          <li><strong>Food:</strong> more than 22.5 g of sugar, 5 g of saturated fat or 1.5 g of salt in 100 g.</li>
          <li>
            <strong>Drinks:</strong> more than 11.25 g of sugar, 2.5 g of saturated fat or 0.75 g of salt in 100 ml, or
            more than 13.5 g, 3 g or 0.9 g in a 250 ml glass.
          </li>
        </ul>
        <p>
          The sugar figure is all the sugar in the product, including what is naturally in milk and fruit. The
          figures are typed in by volunteers, so ones that can’t be right are left out.
        </p>
      </section>

      <section>
        <h2>How the ingredient list is read</h2>
        <ul>
          <li>INS / E numbers are decoded, including lists like “Flavour enhancers (INS 627, 631)”.</li>
          <li>Claims such as “No added sugar” or “Free from MSG” are ignored, so they don’t count as the ingredient itself.</li>
          <li>Each ingredient is counted once, even if it appears several times.</li>
          <li>Numbers that are amounts, like “(211 kcal)” or “sugar (102 g)”, are not read as INS codes.</li>
          <li>
            Text that doesn’t read like an ingredient list, such as a blurry photo, a licence number or a nutrition
            table, is not graded, rather than wrongly getting an A.
          </li>
          <li>Label photos are read in your browser. Only the text is sent to LabelIQ; the photo never leaves your device.</li>
        </ul>
      </section>

      <section>
        <h2>What we look for</h2>
        {rulesError && <p>Could not load the list right now. Please try again later.</p>}
        {!rulesError && rules.length === 0 && <p>Loading the list…</p>}
        <div className="lq-about-rules">
          {Object.entries(byCategory).map(([category, items]) => (
            <div key={category}>
              <h3>{kindOf(category).title}</h3>
              <ul>
                {items.map((rule) => (
                  <li key={rule.name}>
                    <a href={`/ingredient/${rule.slug}`}><strong>{rule.name}</strong></a>: {rule.note}
                    {rule.product_count > 0 && ` In ${rule.product_count} ${rule.product_count === 1 ? 'product' : 'products'}.`}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>Claim vs. Reality</h2>
        <p>
          When a product name, its pack labels or the front-of-pack text you scan makes a promise such as
          “No added sugar”, “Multigrain”, “Made with real fruit”, “High protein”, “Baked, not fried”,
          “Zero cholesterol”, “No preservatives” or “No palm oil”, LabelIQ checks it against the ingredient
          list and the nutrition table, and shows the evidence next to the claim:
        </p>
        <ul>
          <li><strong>Misleading:</strong> the list contradicts the claim, for example maltodextrin or jaggery in a “no added sugar” product, or no whole grain at all in a “multigrain” one.</li>
          <li><strong>Half-truth:</strong> the claim is technically true but leaves something out, for example oats at ingredient #4 behind refined flour, a sugar-free product sweetened with sucralose, or under 20% of calories from protein in a “high protein” one.</li>
          <li><strong>Verified:</strong> nothing in the list contradicts it.</li>
        </ul>
        <p>
          Ingredients are listed by weight, heaviest first, so position is used when no percentage is given.
          Protein is judged by FSSAI’s rule: a “source of protein” gets at least 10% of its calories from protein,
          and “high protein” at least 20%. Claims are read only from the name, labels and front of the pack.
          Statements like “no added preservatives” printed inside the ingredient list are never read as
          ingredients. When the evidence doesn’t settle a claim either way, no card is shown.
        </p>
      </section>

      <section>
        <h2>Nutri-Score and NOVA</h2>
        <p>
          Product cards and pop-ups also show scores calculated by Open Food Facts, when they are available:
        </p>
        <ul>
          <li>
            <strong>Nutri-Score (A to E)</strong> rates overall nutrition: sugar, salt, saturated fat and
            calories count against a product; fibre, protein, fruit and vegetables count for it.
          </li>
          <li>
            <strong>NOVA (1 to 4)</strong> describes how processed a food is:{' '}
            {Object.entries(NOVA_GROUPS)
              .map(([n, g]) => `${n} = ${g.label.toLowerCase()}`)
              .join('; ')}
            .
          </li>
        </ul>
      </section>

      <section>
        <h2>Where the data comes from</h2>
        <p>
          Products, ingredient lists, photos, allergens and scores come from{' '}
          <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>, a free
          database built by volunteers, filtered to products sold in India. Entries can be incomplete or out of
          date, so always check the packet, especially for allergies. You can add or correct a product on Open
          Food Facts, or use “Report a problem” in any product pop-up.
        </p>
        <p>
          Product photos are taken by Open Food Facts volunteers and shared under{' '}
          <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>.
          LabelIQ removes the background and places each packet on white; the edited photos are shared under the
          same licence.
        </p>
        <p>
          LabelIQ is for general information only and is not medical or dietary advice.
        </p>
      </section>
    </article>
  );
}

export default HowWeGrade;
