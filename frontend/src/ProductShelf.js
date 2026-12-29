import React from 'react';
import ProductImage from './ProductImage';
import { ProfileBadge } from './ProfileMatch';
import { matchProfile } from './profile';
import { GradeTile, NutriLetter, additiveGrade, flagText, nutriGrade, novaGroup } from './foodScores';
import { HighIn } from './Nutrition';
import { byLine } from './words';
import { Icon } from './Icons';

function ShelfItem({ product, profile, cleanName, onOpen }) {
  const graded = Number(product.has_ingredients) === 1;
  const flagCount = Number(product.flag_count ?? product.risk_count) || 0;
  const { grade } = additiveGrade(Number(product.risk_count) || 0, graded, flagCount);
  const name = cleanName(product.product_name);
  const ultra = novaGroup(product.nova_group) === 4;

  return (
    <article className="lq-item">
      <div className="lq-item-photo">
        <ProductImage
          photo={product.photo_url}
          src={product.image_url}
          alt=""
          className="lq-packet"
          size={400}
          stand
          fallback={<span className="lq-no-photo"><Icon name="packet" size={44} />No photo yet</span>}
        />
      </div>
      <div className="lq-strip">
        <GradeTile grade={grade} />
        <span className="lq-strip-text">
          <span className="lq-strip-label">{graded ? 'Additive grade' : 'Not graded'}</span>
          <strong>{flagText(graded, flagCount)}</strong>
        </span>
      </div>
      <div className="lq-item-text">
        <h3>
          <button type="button" className="lq-item-open" onClick={() => onOpen(product.product_id)}>{name}</button>
        </h3>
        <p className="lq-item-by">
          {byLine(product)}
        </p>
        <ProfileBadge match={matchProfile(product, profile, graded)} />
        <HighIn high={product.high} />
        {(nutriGrade(product.nutriscore_grade) || ultra) && (
          <p className="lq-item-scores">
            <NutriLetter grade={product.nutriscore_grade} />
            {ultra && <span>Ultra-processed</span>}
          </p>
        )}
      </div>
    </article>
  );
}

// Packets standing on a shop shelf, with the additive grade where the price tag would be
export function ProductShelf({ products, ...rest }) {
  return (
    <div className="lq-shelf">
      {products.map((product) => <ShelfItem key={product.product_id} product={product} {...rest} />)}
    </div>
  );
}

// While products load: the same shelf, still empty
export function EmptyShelf() {
  return (
    <div className="lq-shelf lq-shelf-empty" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="lq-item">
          <div className="lq-item-photo" />
          <div className="lq-strip" />
          <div className="lq-item-text" />
        </div>
      ))}
    </div>
  );
}
