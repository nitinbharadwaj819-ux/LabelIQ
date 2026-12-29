// Photo -> text with Tesseract, in the browser: photos never leave the device
import { createWorker } from 'tesseract.js';
import { fixMisreads } from './labelText';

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

// One reader is kept for the page, so a second photo doesn't load it again
let readerPromise = null;
let reportProgress = () => {};

export function getReader() {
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
export async function readImageText(file, onProgress) {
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
    return fixMisreads(text.replace(/\s+/g, ' ').trim());
  } catch (err) {
    dropReader(); // a stuck or broken reader is started fresh next time
    throw err;
  } finally {
    clearTimeout(stallTimer);
    reportProgress = () => {};
  }
}
