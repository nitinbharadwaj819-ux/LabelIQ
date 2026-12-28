import React, { useState } from 'react';
import axios from 'axios';
import { createWorker } from 'tesseract.js';
import ClaimCards from './ClaimCards';
import { ProfilePanel } from './ProfileMatch';
import { matchProfile } from './profile';

const SAMPLE_SNACK_LABEL =
  'Refined Wheat Flour (Maida), Edible Vegetable Oil (Palmolein), Sugar, Invert Sugar Syrup, Maltodextrin, Raising Agents (500(ii), 503(ii)), Emulsifiers (INS 471, 322), Flavour Enhancers (627, 631), Synthetic Food Colour (INS 110), Antioxidant (INS 319).';
const SAMPLE_FRONT = 'Multigrain • No Added Sugar • Zero Trans Fat • Cholesterol Free';

const OCR_MAX_SIDE = 2000;
const OCR_STALL_MS = 45000; // no progress at all for this long: give up instead of spinning forever

const preprocessImageToPng = (file) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      try {
        // Small crops are enlarged so letters are big enough to read; phone photos
        // (often 4000+ px) are shrunk, or reading them can take minutes
        const longest = Math.max(img.width, img.height);
        const scale = longest > OCR_MAX_SIDE
          ? OCR_MAX_SIDE / longest
          : img.width < 1200 ? Math.min(2.5, 1600 / img.width, OCR_MAX_SIDE / longest) : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);

        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;

        let brightnessSum = 0;
        const pixelCount = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          brightnessSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        }
        const isDarkBackground = brightnessSum / pixelCount < 110;

        for (let i = 0; i < data.length; i += 4) {
          let gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          if (isDarkBackground) gray = 255 - gray;
          const contrasted = Math.min(255, Math.max(0, (gray - 128) * 1.45 + 128));
          data[i] = contrasted;
          data[i + 1] = contrasted;
          data[i + 2] = contrasted;
        }
        ctx.putImageData(imageData, 0, 0);

        const pngDataUrl = canvas.toDataURL('image/png');
        URL.revokeObjectURL(objectUrl);
        resolve(pngDataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode this image file. Try taking a screenshot of the ingredients panel instead.'));
    };

    img.src = objectUrl;
  });

// Photo -> text with Tesseract, in the browser. One reader is kept for the page,
// so a second photo (the front of the pack) doesn't load it again.
let readerPromise = null;
let reportProgress = () => {};

function getReader() {
  if (!readerPromise) {
    readerPromise = createWorker('eng', 1, {
      logger: (m) => reportProgress(m),
      errorHandler: (err) => console.error('Tesseract worker error:', err)
    });
    readerPromise.catch(() => { readerPromise = null; });
  }
  return readerPromise;
}

function dropReader() {
  const old = readerPromise;
  readerPromise = null;
  if (old) old.then((w) => w.terminate()).catch(() => {});
}

// onProgress({ stage: 'loading' | 'reading', percent })
async function readImageText(file, onProgress) {
  const cleanPngDataUrl = await preprocessImageToPng(file);
  let stallTimer;
  let fail;
  const stalled = new Promise((_, reject) => { fail = reject; });
  const resetStallTimer = () => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => fail(new Error(
      'Reading the photo is taking too long. Check your connection and try again, or type the ingredients below.'
    )), OCR_STALL_MS);
  };
  reportProgress = (m) => {
    resetStallTimer();
    if (m.status === 'recognizing text') onProgress({ stage: 'reading', percent: Math.round(m.progress * 100) });
    else if (m.status === 'loading language traineddata') onProgress({ stage: 'loading', percent: Math.round(m.progress * 100) });
  };
  resetStallTimer();
  onProgress({ stage: 'loading', percent: 0 });
  try {
    const worker = await Promise.race([getReader(), stalled]).catch((err) => {
      throw err instanceof Error && err.message.startsWith('Reading the photo')
        ? err
        : new Error('Could not load the text reader. Check your connection and try again, or type the ingredients below.');
    });
    onProgress({ stage: 'reading', percent: 0 });
    const { data: { text } } = await Promise.race([worker.recognize(cleanPngDataUrl), stalled]);
    return text.replace(/\s+/g, ' ').trim();
  } catch (err) {
    dropReader(); // a stuck or broken reader is started fresh next time
    throw err;
  } finally {
    clearTimeout(stallTimer);
    reportProgress = () => {};
  }
}

function LabelScanner({ profile, onEditProfile }) {
  const [ingredientsText, setIngredientsText] = useState('');
  const [frontText, setFrontText] = useState('');
  const [frontLoading, setFrontLoading] = useState(false);
  const [imagePreview, setImagePreview] = useState(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState({ stage: 'loading', percent: 0 });
  const [auditLoading, setAuditLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);

  const runAudit = async (textToAudit, frontToCheck) => {
    const cleaned = (textToAudit ?? ingredientsText).trim();
    if (!cleaned) {
      setError('Paste an ingredient list or upload a label photo first.');
      return;
    }

    setAuditLoading(true);
    setError(null);
    try {
      const res = await axios.post('/api/audit-label', {
        ingredientsText: cleaned,
        frontText: (frontToCheck ?? frontText).trim()
      });
      setReport(res.data);
    } catch (err) {
      if (err.response?.status !== 422) console.error('Audit error:', err);
      setReport(null);
      // 422: the text doesn't look like an ingredient list (blurry photo, wrong part of the packet)
      setError(err.response?.status === 422 && err.response.data?.error
        ? err.response.data.error
        : 'Could not run the audit right now. Please try again.');
    }
    setAuditLoading(false);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setReport(null);
    setImagePreview(URL.createObjectURL(file));
    setOcrLoading(true);
    setOcrProgress({ stage: 'loading', percent: 0 });

    try {
      const extracted = await readImageText(file, setOcrProgress);
      setIngredientsText(extracted);

      if (extracted) {
        await runAudit(extracted);
      } else {
        setError('No readable text detected. Try cropping tightly around just the ingredients section.');
      }
    } catch (err) {
      console.error('OCR failed:', err);
      setError(err.message || 'Image OCR failed. You can still paste the ingredients manually below.');
    } finally {
      setOcrLoading(false);
      e.target.value = '';
    }
  };

  // Optional second photo: the front of the pack, to check its claims against the ingredients
  const handleFrontUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setFrontLoading(true);
    try {
      const extracted = await readImageText(file, () => {});
      setFrontText(extracted);
      if (!extracted) setError('No readable text found on the front photo. You can type the claims instead.');
      else if (ingredientsText.trim()) await runAudit(ingredientsText, extracted);
    } catch (err) {
      console.error('Front OCR failed:', err);
      setError(err.message || 'Could not read the front photo. You can type the claims instead.');
    } finally {
      setFrontLoading(false);
      e.target.value = '';
    }
  };

  const getCategoryStyle = (category = '') => {
    const lower = category.toLowerCase();
    if (lower.includes('sugar') || lower.includes('sweetener')) return { bg: '#fffbeb', color: '#b45309' };
    if (lower.includes('oil') || lower.includes('fat')) return { bg: '#f5f3ff', color: '#6d28d9' };
    if (lower.includes('preservative')) return { bg: '#fef2f2', color: '#dc2626' };
    if (lower.includes('color')) return { bg: '#eff6ff', color: '#1d4ed8' };
    if (lower.includes('flavor')) return { bg: '#ecfdf5', color: '#047857' };
    return { bg: '#f3f4f6', color: '#374151' };
  };

  return (
    <div className="lq-scanner-layout">
      {/* Left Input Sheet */}
      <section className="lq-panel">
        <div className="lq-panel-header">
          <div>
            <h2 className="lq-panel-title">Scan or Paste Any Label</h2>
            <p className="lq-panel-sub">
              Decodes Indian FSSAI INS codes and ignores false-positive “no sugar / free” marketing claims.
            </p>
          </div>
          <button
            type="button"
            className="lq-btn-secondary"
            style={{ padding: '8px 12px', fontSize: '12px', whiteSpace: 'nowrap' }}
            onClick={() => {
              setIngredientsText(SAMPLE_SNACK_LABEL);
              setFrontText(SAMPLE_FRONT);
              setImagePreview(null);
              runAudit(SAMPLE_SNACK_LABEL, SAMPLE_FRONT);
            }}
          >
            Try Sample Label
          </button>
        </div>

        <div className="lq-dropzone">
          <label className="lq-upload-trigger">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            Upload Label Photo
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              disabled={ocrLoading || frontLoading}
              className="lq-visually-hidden"
            />
          </label>
          <div style={{ fontSize: '12px', color: '#555961', marginTop: '8px', fontWeight: 500 }}>
            Supports JPG, PNG, WebP & dark packets • Crop closely around ingredients for sharpest OCR
          </div>

          {ocrLoading && (
            <div style={{ marginTop: '14px' }}>
              <div style={{ fontWeight: 700, color: '#4338ca', fontSize: '13px', marginBottom: '6px' }}>
                {ocrProgress.stage === 'loading'
                  ? `Loading the text reader…${ocrProgress.percent ? ` ${ocrProgress.percent}%` : ''}`
                  : `Reading label text… ${ocrProgress.percent}%`}
              </div>
              <div className="lq-progress-track" style={{ maxWidth: '280px', margin: '0 auto' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${ocrProgress.stage === 'reading' ? ocrProgress.percent : 0}%`,
                    background: '#4338ca',
                    transition: 'width 0.15s ease'
                  }}
                />
              </div>
            </div>
          )}

          {imagePreview && (
            <img
              src={imagePreview}
              alt="Uploaded food label"
              style={{ maxWidth: '100%', maxHeight: '160px', marginTop: '14px', borderRadius: '10px', border: '1px solid #d1d5db' }}
            />
          )}
        </div>

        <textarea
          rows={5}
          className="lq-textarea"
          value={ingredientsText}
          onChange={(e) => setIngredientsText(e.target.value)}
          aria-label="Ingredient list"
          placeholder="Or paste raw ingredients directly (e.g., Refined wheat flour, Palmolein oil, Maltodextrin, INS 627, INS 631, INS 319)..."
        />

        <div className="lq-front-claims">
          <label className="lq-front-label" htmlFor="lq-front-text">
            Front of pack (optional): claims to fact-check
          </label>
          <div className="lq-front-claims-row">
            <input
              id="lq-front-text"
              type="text"
              maxLength={500}
              value={frontText}
              onChange={(e) => setFrontText(e.target.value)}
              placeholder="e.g. No added sugar, Multigrain, High protein"
            />
            <label className="lq-btn-secondary lq-front-scan" style={{ padding: '8px 12px', fontSize: '12px', whiteSpace: 'nowrap' }}>
              {frontLoading ? 'Reading…' : 'Scan front'}
              <input
                type="file"
                accept="image/*"
                onChange={handleFrontUpload}
                disabled={frontLoading || ocrLoading}
                className="lq-visually-hidden"
              />
            </label>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
          <button
            type="button"
            className="lq-btn-primary"
            onClick={() => runAudit()}
            disabled={auditLoading || ocrLoading || frontLoading}
            style={{ flex: 1 }}
          >
            {auditLoading ? 'Auditing Ingredients...' : 'Run Additive Audit'}
          </button>
          <button
            type="button"
            className="lq-btn-secondary"
            onClick={() => {
              setIngredientsText('');
              setFrontText('');
              setImagePreview(null);
              setReport(null);
              setError(null);
            }}
          >
            Clear
          </button>
        </div>

        {error && (
          <div style={{ marginTop: '14px', padding: '12px 14px', backgroundColor: '#fef2f2', color: '#dc2626', borderRadius: '10px', fontSize: '13px', fontWeight: 600 }}>
            {error}
          </div>
        )}
      </section>

      {/* Right Scorecard Sheet */}
      <section className="lq-panel">
        <div className="lq-panel-header">
          <div>
            <h2 className="lq-panel-title">Audit Scorecard</h2>
            <p className="lq-panel-sub">Real-time additive & INS code verdict</p>
          </div>
          {report && (
            <span className={`lq-tag grade-${report.grade}`}>Additive grade {report.grade}</span>
          )}
        </div>

        {!report ? (
          <div style={{ padding: '44px 16px', textAlign: 'center', color: '#828894' }}>
            <div style={{ fontSize: '34px', marginBottom: '10px' }}>🔍</div>
            <div style={{ fontWeight: 700, color: '#1c1c1c', marginBottom: '4px' }}>
              Ready to audit
            </div>
            <div style={{ fontSize: '13px', lineHeight: 1.5 }}>
              Upload a packet photo, paste an ingredient list, or tap <strong>Try Sample Label</strong> to preview the breakdown.
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '18px' }}>
              <div
                className={`grade-${report.grade}`}
                style={{
                  minWidth: '68px',
                  height: '68px',
                  borderRadius: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800
                }}
              >
                <span style={{ fontSize: '28px', lineHeight: 1 }}>{report.grade}</span>
                <span className="lq-grade-box-label">Additive<br />grade</span>
              </div>

              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '20px', fontWeight: 800, color: '#1c1c1c' }}>
                  {report.label}
                </h3>
                <div style={{ fontSize: '13px', color: '#555961', fontWeight: 500 }}>
                  <strong>{report.total_flagged}</strong> flagged ingredients across{' '}
                  <strong>{report.risk_categories_count}</strong> categories
                </div>
              </div>
            </div>

            <ProfilePanel match={matchProfile(report, profile, true)} onEdit={onEditProfile} scanned />

            <ClaimCards claims={report.claims} headingId="lq-scan-claims-heading" />

            {report.ignored_negation_claims.length > 0 && (
              <div style={{ marginBottom: '16px', padding: '10px 14px', backgroundColor: '#fff9e6', border: '1px solid #fde68a', borderRadius: '10px', fontSize: '12px', color: '#92400e', lineHeight: 1.5 }}>
                <strong>Negation filter applied (ignored claims):</strong>{' '}
                {report.ignored_negation_claims.join(', ')}
              </div>
            )}

            {report.flagged_additives.length === 0 ? (
              <div style={{ padding: '16px', backgroundColor: '#f7fff9', border: '1px solid #c5e8cc', color: '#0c831f', borderRadius: '10px', fontSize: '14px', fontWeight: 600 }}>
                No tracked hidden sugars, refined palm oils, synthetic colors, or INS additives detected.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '10px' }}>
                {report.flagged_additives.map((item, idx) => {
                  const pill = getCategoryStyle(item.risk_category);
                  return (
                    <div key={idx} className="lq-additive-row">
                      <div>
                        <div style={{ fontWeight: 700, color: '#1c1c1c', fontSize: '14px' }}>
                          {item.exact_ingredient}
                        </div>
                        <div style={{ fontSize: '12px', color: '#555961', marginTop: '3px', lineHeight: 1.45 }}>
                          {item.note}
                        </div>
                      </div>
                      <span
                        style={{
                          padding: '4px 9px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          backgroundColor: pill.bg,
                          color: pill.color
                        }}
                      >
                        {item.risk_category}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export default LabelScanner;