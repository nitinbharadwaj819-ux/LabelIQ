// Adding the ingredient list of a product that has none (see backend/addedLists.js)
import axios from 'axios';
import { REQUEST_TIMEOUT_MS } from './search';

const KEY = 'lq-list-key'; // a random key, so only this device can correct the lists it added
const MINE = 'lq-my-lists'; // their barcodes

let keyForThisVisit = null; // private browsing can't store it

function editKey() {
  if (keyForThisVisit) return keyForThisVisit;
  try {
    keyForThisVisit = localStorage.getItem(KEY);
  } catch {
    // storage is blocked
  }
  if (!/^[0-9a-f]{32}$/.test(keyForThisVisit || '')) {
    const bytes = window.crypto.getRandomValues(new Uint8Array(16));
    keyForThisVisit = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    try {
      localStorage.setItem(KEY, keyForThisVisit);
    } catch {
      // the list can still be corrected during this visit
    }
  }
  return keyForThisVisit;
}

let mine = null;
function myLists() {
  if (mine) return mine;
  try {
    const saved = JSON.parse(localStorage.getItem(MINE) || '[]');
    mine = new Set(Array.isArray(saved) ? saved : []);
  } catch {
    mine = new Set();
  }
  return mine;
}

export const addedHere = (productId) => myLists().has(String(productId));

// Stores the list and returns the graded product
export async function saveList(productId, ingredientsText, productName) {
  const res = await axios.post(
    `/api/products/${productId}/ingredients`,
    { ingredientsText, productName, editKey: editKey() },
    { timeout: REQUEST_TIMEOUT_MS }
  );
  myLists().add(String(productId));
  try {
    localStorage.setItem(MINE, JSON.stringify([...myLists()]));
  } catch {
    // private browsing
  }
  return res.data;
}

// The last digit of a barcode is a checksum. The server checks it too.
export function validBarcode(code) {
  if (!/^\d{8,14}$/.test(code)) return false;
  const digits = [...code].reverse().map(Number);
  const sum = digits.slice(1).reduce((total, digit, i) => total + digit * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === digits[0];
}
