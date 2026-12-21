import React, { useEffect, useRef, useState } from 'react';

const isBarcode = (value) => /^\d{8,14}$/.test(value);

// Loaded only when someone scans, so the main page stays small.
async function createReader() {
  const [{ BrowserMultiFormatReader }, { DecodeHintType, BarcodeFormat }] = await Promise.all([
    import('@zxing/browser'),
    import('@zxing/library')
  ]);
  const hints = new Map([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]],
    [DecodeHintType.TRY_HARDER, true]
  ]);
  return new BrowserMultiFormatReader(hints);
}

function cameraErrorMessage(err) {
  if (err?.name === 'NotAllowedError') return 'Camera access was blocked. Allow it in your browser settings, or upload a photo of the barcode instead.';
  if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') return 'No camera was found. Upload a photo of the barcode instead.';
  if (window.isSecureContext === false) return 'The camera only works on a secure (https) page.';
  return 'Could not start the camera. Upload a photo of the barcode instead.';
}

function BarcodeScanner({ onFound }) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState('');
  const [typed, setTyped] = useState('');
  const canUseCamera = Boolean(navigator.mediaDevices?.getUserMedia);

  const stopCamera = () => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setScanning(false);
  };

  useEffect(() => () => controlsRef.current?.stop(), []);

  const found = (code, fromCamera = false) => {
    stopCamera();
    if (fromCamera) navigator.vibrate?.(60);
    setMessage('');
    onFound(code);
  };

  const startCamera = async () => {
    setMessage('');
    setStarting(true);
    try {
      const reader = await createReader();
      setScanning(true);
      controlsRef.current = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } } },
        videoRef.current,
        (result) => {
          const code = result?.getText();
          if (code && isBarcode(code)) found(code, true);
        }
      );
    } catch (err) {
      setScanning(false);
      setMessage(cameraErrorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const scanPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMessage('Reading the barcode…');
    const url = URL.createObjectURL(file);
    try {
      const reader = await createReader();
      const code = (await reader.decodeFromImageUrl(url)).getText();
      if (isBarcode(code)) found(code);
      else setMessage('That doesn’t look like a food barcode. Try another photo.');
    } catch {
      setMessage('No barcode found in that photo. Get closer, keep it sharp and well lit, or type the number below.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const submitTyped = (e) => {
    e.preventDefault();
    const code = typed.replace(/\s+/g, '');
    if (!isBarcode(code)) {
      setMessage('A barcode is 8 to 14 digits, printed under the bars.');
      return;
    }
    found(code);
  };

  return (
    <section className="lq-panel lq-barcode">
      <div className="lq-panel-header">
        <div>
          <h2 className="lq-panel-title">Scan a Barcode</h2>
          <p className="lq-panel-sub">Point your camera at the barcode on the packet to open its grade.</p>
        </div>
      </div>

      <div className={`lq-barcode-video ${scanning ? 'is-on' : ''}`}>
        <video ref={videoRef} muted playsInline aria-label="Camera preview" />
        {scanning && <div className="lq-barcode-guide" aria-hidden="true" />}
      </div>

      <div className="lq-barcode-actions">
        {canUseCamera && !scanning && (
          <button type="button" className="lq-btn-primary" onClick={startCamera} disabled={starting}>
            {starting ? 'Starting camera…' : 'Scan with camera'}
          </button>
        )}
        {scanning && (
          <button type="button" className="lq-btn-secondary" onClick={stopCamera}>
            Stop camera
          </button>
        )}
        <label className="lq-btn-secondary lq-file-btn">
          Upload barcode photo
          <input type="file" accept="image/*" className="lq-visually-hidden" onChange={scanPhoto} />
        </label>
      </div>

      <form className="lq-barcode-form" onSubmit={submitTyped}>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Or type the barcode number"
          aria-label="Barcode number"
          maxLength={20}
        />
        <button type="submit" className="lq-btn-secondary">Look up</button>
      </form>

      {message && <p className="lq-barcode-msg" role="status">{message}</p>}
    </section>
  );
}

export default BarcodeScanner;
