import React, { useEffect, useRef, useState } from 'react';
import { CORNERS, START_BOX, cropArea, moveBox, resizeBox } from './crop';

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const KEY_STEP = 0.02;
const MAX_CROP_SIDE = 2400; // more than the text reader needs, and larger ones are slow on phones

function cameraProblem(err) {
  if (!navigator.mediaDevices?.getUserMedia) return 'The camera isn’t available in this browser. Choose a photo instead.';
  if (err?.name === 'NotAllowedError') return 'Camera access was blocked. Allow it in your browser settings, or choose a photo instead.';
  if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') return 'No camera was found. Choose a photo instead.';
  return 'Could not start the camera. Choose a photo instead.';
}

function CropBox({ box, onChange }) {
  const frameRef = useRef(null);
  const drag = useRef(null); // where the finger went down, and the box as it was then

  const start = (e, corner) => {
    if (e.button > 0 || drag.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, box, corner };
  };
  const move = (e) => {
    const from = drag.current;
    if (!from || from.pointer !== e.pointerId) return;
    const frame = frameRef.current.parentElement.getBoundingClientRect();
    const dx = (e.clientX - from.x) / frame.width;
    const dy = (e.clientY - from.y) / frame.height;
    onChange(from.corner ? resizeBox(from.box, from.corner, dx, dy) : moveBox(from.box, dx, dy));
  };
  const end = (e) => {
    if (drag.current?.pointer === e.pointerId) drag.current = null;
  };
  const dragging = { onPointerMove: move, onPointerUp: end, onPointerCancel: end };

  return (
    <div
      className="lq-crop-box"
      ref={frameRef}
      style={{
        left: `${box.left * 100}%`,
        top: `${box.top * 100}%`,
        width: `${(box.right - box.left) * 100}%`,
        height: `${(box.bottom - box.top) * 100}%`
      }}
      role="group"
      aria-label="Crop box"
      onPointerDown={(e) => start(e, null)}
      {...dragging}
    >
      {CORNERS.map((corner) => (
        <button
          key={corner.label}
          type="button"
          className={`lq-crop-corner is-${corner.x} is-${corner.y}`}
          aria-label={`${corner.label}, move with the arrow keys`}
          onPointerDown={(e) => start(e, corner)}
          {...dragging}
          onKeyDown={(e) => {
            const step = ARROWS[e.key];
            if (!step) return;
            e.preventDefault();
            onChange(resizeBox(box, corner, step[0] * KEY_STEP, step[1] * KEY_STEP));
          }}
        />
      ))}
    </div>
  );
}

const toCanvas = (source, area, scale = 1) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  canvas.getContext('2d').drawImage(source, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  return canvas;
};

const toBlob = (canvas, type) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not use this photo. Try another one.'))), type, 0.95);
});

const loadImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => resolve({ img, url });
  img.onerror = () => {
    URL.revokeObjectURL(url);
    reject(new Error('This photo can’t be opened. Try another one.'));
  };
  img.src = url;
});

// The camera with a crop box over it. The photo can be cropped again after it is taken, and
// onCropped gets only the part inside the box, as an image file.
function PhotoCropper({ onCropped, onType }) {
  const videoRef = useRef(null);
  const photoRef = useRef(null); // the whole photo: { source, width, height }
  const mainRef = useRef(null); // the shutter, or "Use this photo"
  const [box, setBox] = useState(START_BOX);
  const [size, setSize] = useState(null); // of the camera picture or the photo
  const [photo, setPhoto] = useState(null); // address of the photo shown, or null for the live camera
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  // The camera runs only while it is on screen
  useEffect(() => {
    if (photo) return undefined;
    let stopped = false;
    let stream = null;
    const begin = async () => {
      try {
        const opened = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } }
        });
        if (stopped) {
          opened.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = opened;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      } catch (err) {
        if (stopped) return;
        setProblem(cameraProblem(err));
      }
    };
    begin();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [photo]);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo);
  }, [photo]);

  const ready = Boolean(size);
  useEffect(() => {
    if (ready) mainRef.current?.focus();
  }, [ready, photo]);

  const show = (source, width, height, url) => {
    photoRef.current = { source, width, height };
    setSize({ width, height });
    setPhoto(url);
    setProblem('');
  };

  const run = async (task) => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  };

  const takePhoto = () => run(async () => {
    const video = videoRef.current;
    navigator.vibrate?.(40);
    const canvas = toCanvas(video, { x: 0, y: 0, width: video.videoWidth, height: video.videoHeight });
    show(canvas, canvas.width, canvas.height, URL.createObjectURL(await toBlob(canvas, 'image/jpeg')));
  });

  const choosePhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    run(async () => {
      const { img, url } = await loadImage(file);
      setBox({ left: 0.04, top: 0.04, right: 0.96, bottom: 0.96 });
      show(img, img.naturalWidth, img.naturalHeight, url);
    });
  };

  const retake = () => {
    photoRef.current = null;
    setSize(null);
    setBox(START_BOX);
    setProblem('');
    setPhoto(null);
  };

  const usePhoto = () => run(async () => {
    const { source, width, height } = photoRef.current;
    const area = cropArea(box, width, height);
    const scale = Math.min(1, MAX_CROP_SIDE / Math.max(area.width, area.height));
    onCropped(await toBlob(toCanvas(source, area, scale), 'image/png'));
  });

  const ratio = size ? size.width / size.height : 3 / 4;

  return (
    <div className="lq-crop">
      <p className="lq-crop-help" role="status">
        {busy ? 'One moment…' : problem || (photo
          ? 'Drag the corners so only the ingredients are inside, then use the photo.'
          : ready
            ? 'Fit the ingredient list inside the box. Drag the corners to change it.'
            : 'Starting the camera…')}
      </p>

      <div className="lq-crop-stage">
        {/* As large as fits, in the photo's own shape, so the box lines up with the picture */}
        <div className="lq-crop-frame" style={{ aspectRatio: String(ratio), width: `min(100cqw, ${100 * ratio}cqh)` }}>
          {photo
            ? <img src={photo} alt="Your packet, ready to crop" draggable={false} />
            : (
              <video
                ref={videoRef}
                muted
                playsInline
                aria-label="Camera preview"
                onLoadedMetadata={(e) => setSize({ width: e.target.videoWidth, height: e.target.videoHeight })}
                // Phones swap width and height when they are turned
                onResize={(e) => e.target.videoWidth && setSize({ width: e.target.videoWidth, height: e.target.videoHeight })}
              />
            )}
          {ready && <CropBox box={box} onChange={setBox} />}
        </div>
      </div>

      <div className="lq-crop-buttons">
        {photo ? (
          <>
            <button type="button" className="lq-link" onClick={retake} disabled={busy}>Take it again</button>
            <button type="button" className="lq-btn-primary" onClick={usePhoto} disabled={busy} ref={mainRef}>Use this photo</button>
          </>
        ) : (
          <>
            {/* Without a camera, choosing a photo is the main way in */}
            <label className={`${problem && !ready ? 'lq-btn-primary' : 'lq-link'} lq-file`}>
              Choose a photo
              <input type="file" accept="image/*" className="lq-visually-hidden" onChange={choosePhoto} disabled={busy} />
            </label>
            {!(problem && !ready) && (
              <button type="button" className="lq-shutter" onClick={takePhoto} disabled={!ready || busy} ref={mainRef} aria-label="Take the photo" />
            )}
            <button type="button" className="lq-link" onClick={onType}>Type it in</button>
          </>
        )}
      </div>
    </div>
  );
}

export default PhotoCropper;
