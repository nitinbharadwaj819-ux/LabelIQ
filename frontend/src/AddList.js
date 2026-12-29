import React, { useEffect, useRef, useState } from 'react';
import PhotoCropper from './PhotoCropper';
import { getReader, readImageText } from './readPhoto';
import { trimToList } from './labelText';
import { saveList } from './addedLists';

// Photograph, crop, check, save. `text` is given when correcting a list added earlier.
function AddList({ productId, name, askName, text: savedText = '', onSaved }) {
  const [step, setStep] = useState(savedText ? 'check' : 'photo'); // 'photo' | 'reading' | 'check'
  const [progress, setProgress] = useState({ stage: 'loading', percent: 0 });
  const [preview, setPreview] = useState(null);
  const [text, setText] = useState(savedText);
  const [productName, setProductName] = useState(name || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const headingRef = useRef(null);
  const open = useRef(true);

  useEffect(() => {
    open.current = true;
    if (!savedText) getReader().catch(() => {}); // loads while the photo is being taken
    return () => { open.current = false; };
  }, [savedText]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  useEffect(() => {
    if (step !== 'photo') headingRef.current?.focus();
  }, [step]);

  const read = async (photo) => {
    setPreview(URL.createObjectURL(photo));
    setError('');
    setStep('reading');
    try {
      const found = trimToList(await readImageText(photo, (p) => open.current && setProgress(p)));
      if (!open.current) return;
      setText(found);
      if (!found) setError('We couldn’t read any text in that photo. Take it again closer and in good light, or type the list in.');
    } catch (err) {
      if (!open.current) return;
      console.error('Reading the photo failed:', err);
      setError(err.message || 'We couldn’t read that photo. Take it again, or type the list in.');
    }
    setStep('check');
  };

  const save = async (e) => {
    e.preventDefault();
    if (askName && productName.trim().length < 2) {
      setError('Type the product’s name as it is on the packet.');
      return;
    }
    if (!text.trim()) {
      setError('Take a photo of the ingredient list or type it in first.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const product = await saveList(productId, text.trim(), productName.trim());
      if (open.current) onSaved(product);
    } catch (err) {
      if (!open.current) return;
      setError(err.response?.data?.error || 'Could not save the list right now. Please try again.');
      setSaving(false);
    }
  };

  if (step === 'photo') {
    return (
      <div className="lq-add-camera">
        <h2 id="lq-modal-title">Photograph the ingredients</h2>
        <PhotoCropper onCropped={read} onType={() => { setError(''); setStep('check'); }} />
      </div>
    );
  }

  return (
    <div className="lq-add">
      <h2 id="lq-modal-title" tabIndex={-1} ref={headingRef}>
        {step === 'reading' ? 'Reading the ingredients' : 'Check the ingredients'}
      </h2>
      {preview && <img src={preview} alt="The part of the packet you photographed" className="lq-add-preview" />}

      {step === 'reading' ? (
        <div className="lq-reading" role="status">
          {progress.stage === 'loading' ? 'Loading the text reader…' : `Reading the label… ${progress.percent}%`}
          <span className="lq-reading-track">
            <span style={{ width: `${progress.stage === 'reading' ? progress.percent : 0}%` }} />
          </span>
        </div>
      ) : (
        <form onSubmit={save}>
          {askName && (
            <label className="lq-field">
              Product name
              <input
                type="text"
                value={productName}
                maxLength={80}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Brand and name on the front"
              />
            </label>
          )}
          <label className="lq-field">
            Ingredients
            <textarea
              rows={8}
              value={text}
              maxLength={5000}
              onChange={(e) => setText(e.target.value)}
              placeholder="Refined wheat flour, palmolein oil, sugar, flavour enhancers (627, 631)"
            />
          </label>
          <p className="lq-muted">
            Fix any words that don’t match the packet. This text is saved for everyone who scans this product. Your photo stays on this device.
          </p>
          {error && <p className="lq-notice is-bad" role="alert">{error}</p>}
          <div className="lq-actions">
            <button type="submit" className="lq-btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save and see the grade'}</button>
            <button type="button" className="lq-btn-secondary" disabled={saving} onClick={() => { setError(''); setStep('photo'); }}>
              {preview ? 'Take it again' : 'Take a photo'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default AddList;
