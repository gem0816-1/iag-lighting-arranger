import { cueDocument, makeSheet, parseSheet, secondsAt, setSheetLyrics } from './cue-sheet.js';
import { makeLyric, sortLyrics } from './lyrics.js';

const LEGACY_KEY = 'iag-web-arranger:draft:v1';
const LEGACY_ID = 'legacy-v1';
export const UNTITLED = '未命名编排';
let connection;

export function namedDraft(name) {
  return Boolean(name?.trim() && name.trim() !== UNTITLED);
}

export function newDraft(sheet) {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join('');
  return { id, revision: 0, sheet, position: 0, zoom: 1, reference: null };
}

function database() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('iag-web-arranger-drafts', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('entries', { keyPath: 'id' });
      request.result.createObjectStore('projects');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

function resultOf(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveDraft(draft) {
  const db = await database();
  const { id, revision, sheet, position, zoom, reference } = draft;
  const entry = {
    id, revision: revision + 1, name: sheet.timeline_name, updatedAt: Date.now(),
    cues: sheet.cues.length, duration: secondsAt(sheet.duration_frames, sheet.fps),
    position, zoom, reference,
  };
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(['entries', 'projects'], 'readwrite');
    const entries = transaction.objectStore('entries');
    let conflict = false;
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(conflict
      ? new DOMException('草稿已在另一个标签页保存。', 'DraftConflict')
      : transaction.error);
    const previous = entries.get(id);
    previous.onsuccess = () => {
      if ((previous.result?.revision ?? 0) !== revision) {
        conflict = true;
        transaction.abort();
        return;
      }
      entries.put(entry);
      const projects = transaction.objectStore('projects');
      projects.put(cueDocument(sheet), id);
      // Keep the v1 project readable on its original key, including by older editors.
      const detailsKey = ['editor', id];
      if (sheet.lyrics?.length || sheet.videoUrl) {
        const lyrics = sheet.lyrics?.map(({ startMs, endMs, text }) => ({ startMs, endMs, text }));
        projects.put({ lyrics, videoUrl: sheet.videoUrl }, detailsKey);
      } else projects.delete(detailsKey);
    };
  });
  return entry;
}

async function migrateLegacy(db) {
  if (await resultOf(db.transaction('entries').objectStore('entries').get(LEGACY_ID))) return;
  let sheet;
  try {
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) sheet = parseSheet(legacy);
  } catch {
    // The legacy value stays available for recovery if it cannot be read.
  }
  if (!sheet || (!sheet.cues.length && JSON.stringify(cueDocument(sheet)) === JSON.stringify(makeSheet()))) return;
  try {
    await saveDraft({ id: LEGACY_ID, revision: 0, sheet, position: 0, zoom: 1, reference: null });
  } catch (error) {
    if (error?.name !== 'DraftConflict') throw error;
  }
}

export async function listDrafts() {
  const db = await database();
  await migrateLegacy(db);
  const entries = await resultOf(db.transaction('entries').objectStore('entries').getAll());
  return entries.sort((first, second) => second.updatedAt - first.updatedAt);
}

export async function loadDraft(id) {
  const db = await database();
  const transaction = db.transaction(['entries', 'projects']);
  const projects = transaction.objectStore('projects');
  const [entry, project, details] = await Promise.all([
    resultOf(transaction.objectStore('entries').get(id)),
    resultOf(projects.get(id)),
    resultOf(projects.get(['editor', id])),
  ]);
  if (!entry || !project) throw new Error('找不到这份草稿。');
  let sheet = parseSheet(JSON.stringify(project));
  if (details?.lyrics?.length) sheet = setSheetLyrics(sheet, sortLyrics(details.lyrics.map(makeLyric)));
  if (details?.videoUrl) sheet.videoUrl = details.videoUrl;
  return { ...entry, sheet };
}
