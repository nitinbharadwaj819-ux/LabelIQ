import React, { useState } from 'react';
import axios from 'axios';
import { createWorker } from 'tesseract.js';
import ClaimCards from './ClaimCards';
import MarkedText from './MarkedText';
import FlaggedList from './FlaggedList';
import { GradeTile } from './foodScores';
import { ProfilePanel } from './ProfileMatch';
import { matchProfile } from './profile';

const SAMPLE_SNACK_LABEL =
  'Refined Wheat Flour (Maida), Edible Vegetable Oil (Palmolein), Sugar, Invert Sugar Syrup, Maltodextrin, Raising Agents (500(ii), 503(ii)), Emulsifiers (INS 471, 322), Flavour Enhancers (627, 631), Synthetic Food Colour (INS 110), Antioxidant (INS 319).';
const SAMPLE_FRONT = 'Multigrain, No Added Sugar, Zero Trans Fat, Cholesterol Free';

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
  const [report, setReport] = useState(null); // the API's result, plus the text it is about
  const [error, setError] = useState(null);

  const runAudit = async (textToAudit, frontToCheck) => {
    const cleaned = (textToAudit ?? ingredientsText).trim();
    if (!cleaned) {
      setError('Add a photo of the ingredient list or type it in first.');
      return;
    }

    setAuditLoading(true);
    setError(null);
    try {
      const res = await axios.post('/api/audit-label', {
        ingredientsText: cleaned,
        frontText: (frontToCheck ?? frontText).trim()
      });
      setReport({ ...res.data, text: cleaned });
    } catch (err) {
      if (err.response?.status !== 422) console.error('Audit error:', err);
      setReport(null);
      // 422: the text doesn't look like an ingredient list (blurry photo, wrong part of the packet)
      setError(err.response?.status === 422 && err.response.data?.error
        ? err.response.data.error
        : 'Could not check the ingredients right now. Please try again.');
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

  return (
    <div className="lq-scan">
      <section className="lq-scan-input" aria-labelledby="lq-list-input-heading">
        <h2 id="lq-list-input-heading">Ingredient list</h2>
        <p className="lq-muted">Crop close to the ingredients for the best reading. Your photo stays on this device.</p>

        <div className="lq-actions">
          <label className="lq-btn-primary lq-file">
            Upload a photo of the list
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              disabled={ocrLoading || frontLoading}
              className="lq-visually-hidden"
            />
          </label>
          <button
            type="button"
            className="lq-link"
            onClick={() => {
              setIngredientsText(SAMPLE_SNACK_LABEL);
              setFrontText(SAMPLE_FRONT);
              setImagePreview(null);
              runAudit(SAMPLE_SNACK_LABEL, SAMPLE_FRONT);
            }}
          >
            Try a sample label
          </button>
        </div>

        {ocrLoading && (
          <div className="lq-reading" role="status">
            {ocrProgress.stage === 'loading'
              ? `Loading the text reader…${ocrProgress.percent ? ` ${ocrProgress.percent}%` : ''}`
              : `Reading the label… ${ocrProgress.percent}%`}
            <span className="lq-reading-track">
              <span style={{ width: `${ocrProgress.stage === 'reading' ? ocrProgress.percent : 0}%` }} />
            </span>
          </div>
        )}

        {imagePreview && <img src={imagePreview} alt="The label you uploaded" className="lq-scan-preview" />}

        <label className="lq-field">
          Or type it in
          <textarea
            rows={6}
            value={ingredientsText}
            onChange={(e) => setIngredientsText(e.target.value)}
            placeholder="Refined wheat flour, palmolein oil, sugar, flavour enhancers (627, 631)"
          />
        </label>

        <div className="lq-field">
          <label htmlFor="lq-front-text">Claims on the front of the packet, if you want them checked</label>
          <div className="lq-field-row">
            <input
              id="lq-front-text"
              type="text"
              maxLength={500}
              value={frontText}
              onChange={(e) => setFrontText(e.target.value)}
              placeholder="No added sugar, multigrain"
            />
            <label className="lq-btn-secondary lq-file">
              {frontLoading ? 'Reading…' : 'Use a photo'}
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

        {error && <p className="lq-notice is-bad" role="alert">{error}</p>}

        <div className="lq-actions">
          <button
            type="button"
            className="lq-btn-primary"
            onClick={() => runAudit()}
            disabled={auditLoading || ocrLoading || frontLoading}
          >
            {auditLoading ? 'Checking…' : 'Check ingredients'}
          </button>
          <button
            type="button"
            className="lq-link"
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
      </section>

      <section className="lq-scan-result" aria-label="Result">
        {!report ? (
          <p className="lq-scan-empty">
            The marked-up list shows up here, with each additive named in plain words.
          </p>
        ) : (
          <>
            <div className="lq-strip">
              <GradeTile grade={report.grade} large />
              <span className="lq-strip-text">
                <span className="lq-strip-label">Additive grade</span>
                <strong>{report.label}</strong>
              </span>
            </div>
            <div className="lq-scan-body">
              <MarkedText text={report.text} marks={report.marks} />
              {report.ignored_negation_claims.length > 0 && (
                <p className="lq-muted">
                  Not counted, because the label says they’re absent: {report.ignored_negation_claims.join(', ')}.
                </p>
              )}
              <ProfilePanel match={matchProfile(report, profile, true)} onEdit={onEditProfile} scanned />
              <ClaimCards claims={report.claims} headingId="lq-scan-claims-heading" />
              <section>
                <h3>What we flagged</h3>
                {report.flagged_additives.length === 0
                  ? <p>None of the added sugars, palm oils, synthetic colours or other additives we track are in this list.</p>
                  : <FlaggedList items={report.flagged_additives} marks={report.marks} />}
              </section>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default LabelScanner;
