import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { App as AntApp, Button, Select } from 'antd';
import { ArrowLeftOutlined, DownloadOutlined, FileAddOutlined, FolderOpenOutlined, RedoOutlined, SaveOutlined, UndoOutlined } from '@ant-design/icons';
import CloudUploadButton from './CloudUploadButton.jsx';
import DraftWorkspace, { Brand, DraftNameDialog, FullscreenButton, readProjectFile, toggleFullscreen, useDraftSave } from './DraftWorkspace.jsx';
import Inspector, { CommitField } from './Inspector.jsx';
import ShortcutHelp from './ShortcutHelp.jsx';
import Stage from './Stage.jsx';
import Timeline, { ZOOM_LEVELS } from './Timeline.jsx';
import {
  cueAt, exampleSheet, exportSheet, fileName, frameAt, insertColorPattern, insertCue, makeSheet, moveCueOverwrite,
  removeCueFromSheet, resizeSheet, secondsAt, setSheetLyrics, splitCue, trimCue, updateCue,
} from './cue-sheet.js';
import { exportLyrics, makeLyric, MAX_LYRIC_MS, readLyricsFile, sortLyrics } from './lyrics.js';
import { measureWaveform, usePlayback } from './playback.js';
import { actionShortcut, presetShortcut, SHORTCUT_PRESETS } from './shortcuts.js';
import { editPoints, neighborEdit } from './timeline-edit.js';
import { namedDraft, UNTITLED } from './draft-store.js';
import { parseReferenceLink } from './reference-links.js';

const PRESET_KEY = 'iag-web-arranger:shortcut-preset';
const UNDO_LIMIT = 30;
const PRESET_OPTIONS = Object.entries(SHORTCUT_PRESETS).map(([value, preset]) => ({ value, label: preset.label }));
const REPEATING_SHORTCUTS = new Set(['previousFrame', 'previousFrames', 'nextFrame', 'nextFrames', 'panLeft', 'panRight']);
const LyricEditor = lazy(() => import('./LyricEditor.jsx'));
const ColorPatternEditor = lazy(() => import('./ColorPatternEditor.jsx'));

function initialPreset() {
  try {
    const preset = localStorage.getItem(PRESET_KEY);
    if (Object.hasOwn(SHORTCUT_PRESETS, preset)) return preset;
  } catch {
    // The preset still applies for the current session.
  }
  return 'resolve';
}

function prepareMedia(source, id) {
  return { ...source, id, status: source.kind === 'bilibili' ? 'ready' : 'loading', seconds: 0, peaks: null };
}

function restoreMedia(reference) {
  if (!reference?.url) return null;
  try { return prepareMedia(parseReferenceLink(reference.url), 1); }
  catch { return null; }
}

function downloadText(content, name, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  return <DraftWorkspace Editor={Editor} />;
}

function Editor({ draft, onSwitch, clipboard }) {
  const { message } = AntApp.useApp();
  const [history, setHistory] = useState(() => ({ past: [], sheet: draft.sheet, future: [] }));
  const sheet = history.sheet;
  const [selectedId, setSelectedId] = useState(null);
  const [media, setMedia] = useState(() => restoreMedia(draft.reference));
  const [previousFile, setPreviousFile] = useState(draft.reference?.fileName ?? '');
  const [mediaChanged, setMediaChanged] = useState(false);
  const [preset, setPreset] = useState(initialPreset);
  const [tool, setTool] = useState('select');
  const [snapping, setSnapping] = useState(true);
  const [zoom, setZoom] = useState(() => ZOOM_LEVELS.includes(draft.zoom) ? draft.zoom : 1);
  const [draftDialog, setDraftDialog] = useState(null);
  const [shortcutHelp, setShortcutHelp] = useState(false);
  const [lyricEditor, setLyricEditor] = useState(null);
  const [colorPattern, setColorPattern] = useState(null);
  const [savingName, setSavingName] = useState(false);
  const naming = useRef(false);
  const noticeConflict = useCallback(() => message.info('这份草稿在另一个标签页更新过，本次编辑已另存为一份草稿。'), [message]);
  const { saveState, queue, flush } = useDraftSave(draft, noticeConflict);
  const inputMedia = useRef(null);
  const inputProject = useRef(null);
  const inputLyrics = useRef(null);
  const timelineView = useRef(null);
  const mediaRef = useRef(null);
  const mediaSequence = useRef(media?.id ?? 0);
  const projectRequest = useRef(0);
  const lyricRequest = useRef(0);
  const latestSheet = useRef(sheet);
  const keyboard = useRef(null);
  const saveShortcut = useRef(null);
  const zoomBeforeFit = useRef(1);
  const duration = secondsAt(sheet.duration_frames, sheet.fps);
  const selected = sheet.cues.find((cue) => cue.id === selectedId);
  const hasClips = Boolean(sheet.cues.length || sheet.lyrics?.length);
  const playback = usePlayback(duration, mediaRef, (text) => message.error(text), draft.position);
  const boundaries = useMemo(() => editPoints(sheet), [sheet]);
  const hasWork = Boolean(draft.keep || history.past.length || history.future.length || mediaChanged);
  const fileNameForDraft = media?.file?.name ?? previousFile;
  const referenceUrl = media && !media.file ? media.url : null;
  const reference = useMemo(() => referenceUrl ? { url: referenceUrl } :
    fileNameForDraft ? { fileName: fileNameForDraft } : null, [fileNameForDraft, referenceUrl]);
  const recorded = useRef(draft.revision ? { sheet: draft.sheet, zoom: draft.zoom, referenceUrl: draft.reference?.url ?? null,
    fileNameForDraft: draft.reference?.fileName ?? '' } : null);

  useLayoutEffect(() => {
    keyboard.current = onKeyboard;
    saveShortcut.current = saveCurrentDraft;
    latestSheet.current = sheet;
  });
  useEffect(() => {
    const listener = (event) => keyboard.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  useEffect(() => {
    if (!hasWork) return;
    const last = recorded.current;
    if (last?.sheet === sheet && last.zoom === zoom && last.referenceUrl === referenceUrl &&
        last.fileNameForDraft === fileNameForDraft) return;
    recorded.current = { sheet, zoom, referenceUrl, fileNameForDraft };
    queue({ sheet, zoom, reference, position: playback.clock.read() });
  }, [fileNameForDraft, hasWork, playback.clock, queue, reference, referenceUrl, sheet, zoom]);

  useEffect(() => {
    if (!hasWork) return;
    const hide = () => {
      if (document.hidden && !naming.current) flush({ sheet, zoom, reference, position: playback.clock.read() });
    };
    const leave = () => { flush(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
    };
  }, [flush, hasWork, playback.clock, reference, sheet, zoom]);

  useEffect(() => {
    if (!hasWork || (namedDraft(sheet.timeline_name) && saveState !== 'saving' && saveState !== 'error')) return;
    const confirmLeave = (event) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', confirmLeave);
    return () => window.removeEventListener('beforeunload', confirmLeave);
  }, [hasWork, saveState, sheet.timeline_name]);

  const localMediaUrl = media?.file ? media.url : undefined;
  useEffect(() => () => { if (localMediaUrl) URL.revokeObjectURL(localMediaUrl); }, [localMediaUrl]);
  useEffect(() => () => { lyricRequest.current += 1; }, []);

  function commit(next) {
    setHistory((current) => next === current.sheet ? current : {
      past: [...current.past, current.sheet].slice(-UNDO_LIMIT),
      sheet: next,
      future: [],
    });
  }

  function applyHistory(next) {
    if (!next) return;
    playback.pause();
    const end = secondsAt(next.duration_frames, next.fps);
    if (playback.clock.read() >= end) playback.seek(end);
  }

  function undo() {
    const previous = history.past.at(-1);
    if (!previous) return;
    applyHistory(previous);
    setHistory(({ past, sheet: current, future }) => ({ past: past.slice(0, -1), sheet: previous, future: [current, ...future] }));
  }

  function redo() {
    const next = history.future[0];
    if (!next) return;
    applyHistory(next);
    setHistory(({ past, sheet: current, future }) => ({ past: [...past, current], sheet: next, future: future.slice(1) }));
  }

  function run(action) {
    try {
      action();
    } catch (error) {
      message.error(error.message);
    }
  }

  function leaveEditor(next, keep = false) {
    projectRequest.current += 1;
    lyricRequest.current += 1;
    playback.pause();
    if (!hasWork) onSwitch(next, keep);
    else setDraftDialog({ next, keep, exiting: true });
  }

  async function persistName(name, request = null) {
    if (naming.current) return;
    naming.current = true;
    const next = name === sheet.timeline_name ? sheet : { ...sheet, timeline_name: name };
    setSavingName(true);
    const saved = await flush({ sheet: next, zoom, reference, position: playback.clock.read() });
    naming.current = false;
    setSavingName(false);
    if (!saved) {
      message.error('保存草稿失败。可以导出工程后再退出。');
      return;
    }
    if (request?.exiting) onSwitch(request.next, request.keep);
    else {
      recorded.current = { sheet: next, zoom, referenceUrl, fileNameForDraft };
      commit(next);
      setDraftDialog(null);
    }
  }

  function saveCurrentDraft() {
    if (savingName || draftDialog) return;
    playback.pause();
    if (namedDraft(sheet.timeline_name)) persistName(sheet.timeline_name);
    else setDraftDialog({ exiting: false });
  }

  async function openProject(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const request = ++projectRequest.current;
    try {
      const next = await readProjectFile(file);
      if (request !== projectRequest.current) return;
      leaveEditor(next, true);
    } catch (error) {
      if (request === projectRequest.current) message.error(error.message);
    }
  }

  async function importLyrics(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const request = ++lyricRequest.current;
    try {
      const lyrics = await readLyricsFile(file, Math.round(duration * 1000));
      if (request !== lyricRequest.current) return;
      const next = setSheetLyrics(latestSheet.current, lyrics);
      playback.pause();
      commit(next);
      message.success(`已导入 ${lyrics.length} 段歌词，可撤销。`);
    } catch (error) {
      if (request === lyricRequest.current) message.error(error.message);
    }
  }

  function openLyric(lyric) {
    if (lyricEditor) return;
    lyricRequest.current += 1;
    playback.pause();
    if (lyric) {
      playback.seek(lyric.startMs / 1000);
      setLyricEditor(lyric);
      return;
    }
    const startMs = Math.min(MAX_LYRIC_MS - 1, Math.round(playback.clock.read() * 1000));
    const nextStart = sheet.lyrics?.find((line) => line.startMs > startMs)?.startMs ?? MAX_LYRIC_MS;
    setLyricEditor({ startMs, endMs: Math.min(nextStart, startMs + 2000), text: '' });
  }

  function saveLyric(line) {
    const lyric = makeLyric(line);
    const clips = sheet.lyrics ?? [];
    const updated = line.id ? clips.map((clip) => clip.id === lyric.id ? lyric : clip) : [...clips, lyric];
    const next = setSheetLyrics(sheet, sortLyrics(updated));
    commit(next);
    playback.seek(lyric.startMs / 1000, secondsAt(next.duration_frames, next.fps));
    closeLyric();
  }

  function deleteLyric(id) {
    commit(setSheetLyrics(sheet, sheet.lyrics.filter((lyric) => lyric.id !== id)));
    closeLyric();
  }

  function closeLyric() {
    setLyricEditor({ ...lyricEditor, closing: true });
  }

  function openColorPattern() {
    if (colorPattern) return;
    playback.pause();
    const start = selected ? secondsAt(selected.start_frame, sheet.fps) : playback.clock.read();
    const end = selected ? secondsAt(selected.end_frame, sheet.fps) : Math.min(86_400, start + 2);
    setColorPattern({ start: Number(start.toFixed(3)), end: Number(end.toFixed(3)), replacedId: selected?.id });
  }

  function saveColorPattern(values) {
    const next = insertColorPattern(sheet, values, colorPattern.replacedId);
    commit(next.sheet);
    selectCue(next.cue);
    playback.seek(secondsAt(next.cue.start_frame, next.sheet.fps), secondsAt(next.sheet.duration_frames, next.sheet.fps));
    closeColorPattern();
  }

  function closeColorPattern() {
    setColorPattern({ ...colorPattern, closing: true });
  }

  function openMedia(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const kind = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(file.name) ? 'video' : 'audio';
    loadMedia({ file, kind, url: URL.createObjectURL(file), label: file.name });
  }

  function loadMedia(source) {
    playback.pause();
    if (!hasClips) playback.clock.write(0);
    const id = ++mediaSequence.current;
    setPreviousFile('');
    setMediaChanged(true);
    setMedia(prepareMedia(source, id));
  }

  function removeMedia() {
    playback.pause();
    setPreviousFile('');
    setMediaChanged(true);
    setMedia(null);
  }

  function resize(seconds) {
    const next = resizeSheet(sheet, seconds);
    applyHistory(next);
    commit(next);
  }

  function handleDuration(id, seconds) {
    if (media?.id !== id || media.status === 'error' || media.seconds === seconds || (media.seconds && media.kind !== 'bilibili')) return duration;
    if (!Number.isFinite(seconds) || seconds <= 0) {
      handleReferenceError(id, '请输入有固定时长、可以回看的视频。');
      return duration;
    }
    setMedia((current) => current?.id === id ? { ...current, status: 'ready', seconds } : current);
    let limit = duration;
    if (seconds <= 86_400 && (!hasClips || ((!sheet.cues.length || media.kind === 'bilibili') && seconds > duration))) {
      const next = resizeSheet(sheet, Math.max(secondsAt(1, sheet.fps), seconds));
      commit(next);
      limit = secondsAt(next.duration_frames, next.fps);
      if (playback.clock.read() > limit) playback.seek(limit, limit);
    }
    if (media.file) {
      measureWaveform(media.file, seconds).then((peaks) => {
        setMedia((current) => current?.id === id ? { ...current, peaks } : current);
      }).catch(() => {});
    }
    return limit;
  }

  function handleMetadata(event) {
    const element = event.currentTarget;
    if (!media || element !== mediaRef.current) return;
    handleDuration(media.id, element.duration);
    if (Number.isFinite(element.duration) && element.duration > 0) {
      element.currentTime = Math.min(playback.clock.read(), element.duration);
    }
  }

  function handleEmbeddedReady(id) {
    setMedia((current) => current?.id === id && current.status !== 'error' ? { ...current, status: 'ready' } : current);
  }

  function handleBilibiliSync(id, sync) {
    setMedia((current) => current?.id === id && current.sync !== sync ? { ...current, sync } : current);
  }

  function handleReferenceError(id, text) {
    if (media?.id !== id) return;
    playback.pause();
    if (media.file) {
      setMedia(null);
      message.error(text);
    } else {
      setMedia({ ...media, status: 'error', error: text });
    }
  }

  function handleMediaError(event) {
    if (!media || event.currentTarget !== mediaRef.current) return;
    handleReferenceError(media.id, media.file
      ? '浏览器无法读取这个媒体。可以试试 WAV、MP3 或常见的 MP4。'
      : '这个网址无法作为媒体播放。请检查链接是否可访问，或试试视频文件直链、B 站或 YouTube 视频页。');
  }

  function locateBilibiliTime(seconds) {
    const frame = frameAt(seconds, sheet.fps);
    let limit = duration;
    if (frame >= sheet.duration_frames) {
      const next = resizeSheet(sheet, Math.min(86_400, seconds + Math.max(2, secondsAt(1, sheet.fps))));
      if (frame >= next.duration_frames) throw new Error('此时间超出工程可编排的范围。');
      commit(next);
      limit = secondsAt(next.duration_frames, next.fps);
    }
    playback.pause();
    setSelectedId(null);
    playback.seek(seconds, limit);
  }

  function selectCue(cue) {
    setSelectedId(cue.id);
  }

  function addCue() {
    const frame = frameAt(playback.clock.read(), sheet.fps);
    playback.pause();
    const existing = cueAt(sheet.cues, frame);
    if (existing) {
      setSelectedId(existing.id);
      message.info('此处已有灯效。定位到空白处即可添加。');
      return;
    }
    run(() => {
      const result = insertCue(sheet, frame);
      commit(result.sheet);
      selectCue(result.cue);
    });
  }

  function editCue(patch) {
    if (selected) run(() => {
      const next = updateCue(sheet, selected.id, patch);
      commit(next);
      if ('start_frame' in patch && next !== sheet) playback.seek(secondsAt(patch.start_frame, sheet.fps));
    });
  }

  function applyCueEdit(cue, range, edge, ripple) {
    run(() => {
      const next = edge ? trimCue(sheet, cue, range.start, range.end, ripple) : moveCueOverwrite(sheet, cue, range.start);
      if (next === sheet) return;
      playback.pause();
      commit(next);
    });
  }

  function cutCue(cue, frame) {
    if (!cue) return;
    run(() => {
      const next = splitCue(sheet, cue, frame);
      if (next === sheet) return;
      playback.pause();
      playback.seek(secondsAt(frame, sheet.fps));
      setSelectedId(cue.id);
      commit(next);
    });
  }

  function removeCue(ripple = false) {
    if (!selected) return;
    playback.pause();
    commit(removeCueFromSheet(sheet, selected, ripple));
    setSelectedId(null);
  }

  function copyCue(cut = false) {
    if (!selected) return;
    clipboard.current = { cue: selected, seconds: secondsAt(selected.end_frame - selected.start_frame, sheet.fps) };
    if (cut) removeCue();
  }

  function pasteAt(frame) {
    if (!clipboard.current) return;
    const { cue, seconds } = clipboard.current;
    run(() => {
      const inserted = insertCue(sheet, frame);
      const next = updateCue(inserted.sheet, inserted.cue.id, {
        end_frame: frame + Math.max(1, frameAt(seconds, sheet.fps)),
        mode: cue.mode, color: cue.color, end_color: cue.end_color, speed: cue.speed, brightness: cue.brightness,
      });
      playback.pause();
      commit(next);
      selectCue(inserted.cue);
    });
  }

  function choosePreset(next) {
    setPreset(next);
    try { localStorage.setItem(PRESET_KEY, next); } catch { /* The current tab still uses the preset. */ }
  }

  function changeZoom(delta) {
    setZoom((value) => ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, ZOOM_LEVELS.indexOf(value) + delta))]);
  }

  function seekFrame(value) {
    const frame = Math.max(0, Math.min(value, sheet.duration_frames));
    playback.pause();
    playback.seek(secondsAt(frame, sheet.fps));
    timelineView.current?.revealFrame(frame);
  }

  function nudgeSelectedCue(delta) {
    if (!selected) return;
    const { start_frame: start, end_frame: end } = selected;
    const index = sheet.cues.indexOf(selected);
    const previousEnd = sheet.cues[index - 1]?.end_frame ?? 0;
    const nextStart = sheet.cues[index + 1]?.start_frame ?? sheet.duration_frames;
    if (start + delta < previousEnd || end + delta > nextStart) return;
    run(() => {
      commit(updateCue(sheet, selected.id, { start_frame: start + delta, end_frame: end + delta }));
      seekFrame(start + delta);
    });
  }

  function onKeyboard(event) {
    const target = event.target;
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        target.closest?.('dialog, [role="dialog"], [role="menu"], [role="listbox"], [aria-haspopup="menu"][aria-expanded="true"]') ||
        draftDialog || shortcutHelp || lyricEditor || colorPattern) return;
    const action = actionShortcut(event, preset);
    if (target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="combobox"]')) {
      if (action === 'save' && !event.repeat) {
        event.preventDefault();
        target.blur();
        setTimeout(() => saveShortcut.current?.(), 0);
      }
      return;
    }
    const nextPreset = presetShortcut(event);
    if (nextPreset) {
      event.preventDefault();
      choosePreset(nextPreset);
      return;
    }
    if (!action || (event.repeat && !REPEATING_SHORTCUTS.has(action))) return;
    if (action === 'panLeft' || action === 'panRight') {
      if ((document.fullscreenElement === document.documentElement || target.closest?.('.timeline-panel')) &&
          timelineView.current?.pan(action === 'panLeft' ? -1 : 1)) event.preventDefault();
      return;
    }
    if (action === 'clear' && document.fullscreenElement) return;
    if (target.closest?.('[data-lyric]') && ['lift', 'ripple', 'copy', 'cutClipboard', 'cut', 'nudgeLeft', 'nudgeRight'].includes(action)) return;
    if (((action === 'copy' || action === 'cutClipboard') && !selected) || (action === 'paste' && !clipboard.current)) return;
    if ((action === 'toggle' || action === 'selectAtPlayhead') && target.closest?.('button, a')) return;
    event.preventDefault();
    const frame = frameAt(playback.clock.read(), sheet.fps);

    switch (action) {
      case 'select': case 'trim': case 'blade': setTool(action); break;
      case 'snap': setSnapping((value) => !value); break;
      case 'cut': cutCue(cueAt(sheet.cues, frame), frame); break;
      case 'copy': copyCue(); break;
      case 'cutClipboard': copyCue(true); break;
      case 'paste': pasteAt(frame); break;
      case 'lift': removeCue(); break;
      case 'ripple': removeCue(true); break;
      case 'toggle': if (media?.status !== 'loading') playback.toggle(); break;
      case 'play': if (media?.status !== 'loading') playback.play(); break;
      case 'pause': playback.pause(); break;
      case 'rewind': playback.rewind(); break;
      case 'previousFrame': seekFrame(frame - 1); break;
      case 'previousFrames': seekFrame(frame - 10); break;
      case 'nextFrame': seekFrame(frame + 1); break;
      case 'nextFrames': seekFrame(frame + 10); break;
      case 'previousEdit': seekFrame(neighborEdit(boundaries, frame, -1)); break;
      case 'nextEdit': seekFrame(neighborEdit(boundaries, frame, 1)); break;
      case 'selectAtPlayhead': setSelectedId(cueAt(sheet.cues, frame)?.id ?? null); break;
      case 'start': seekFrame(0); break;
      case 'end': seekFrame(sheet.duration_frames); break;
      case 'nudgeLeft': nudgeSelectedCue(-1); break;
      case 'nudgeRight': nudgeSelectedCue(1); break;
      case 'zoomIn': changeZoom(1); break;
      case 'zoomOut': changeZoom(-1); break;
      case 'zoomFit':
        if (zoom === 1) setZoom(zoomBeforeFit.current);
        else {
          zoomBeforeFit.current = zoom;
          setZoom(1);
        }
        break;
      case 'fullscreen': toggleFullscreen(message); break;
      case 'save': saveCurrentDraft(); break;
      case 'openProject': inputProject.current.click(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'clear': setSelectedId(null); break;
    }
  }

  return (
    <div className="editor editor-open">
      <header className="app-bar">
        <div className="app-bar-inner">
          <Brand />
          <div className="header-actions project-actions" role="group" aria-label="工程文件">
            <Button type="text" icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={() => leaveEditor(null)}>返回草稿</Button>
            <Button type="text" icon={<FileAddOutlined aria-hidden="true" />} onClick={() => leaveEditor(makeSheet())}>新建</Button>
            <Button type="text" icon={<FolderOpenOutlined aria-hidden="true" />} onClick={() => inputProject.current.click()}>打开工程</Button>
          </div>
          <div className="header-actions output-actions">
            <FullscreenButton />
            <CloudUploadButton sheet={sheet} referenceVideo={media?.kind !== 'audio' ? referenceUrl : null}
              onAssociate={(videoUrl) => { if (videoUrl !== sheet.videoUrl) commit({ ...sheet, videoUrl }); }} />
            <Button type="primary" icon={<DownloadOutlined aria-hidden="true" />} disabled={!sheet.cues.length}
              onClick={() => downloadText(exportSheet(sheet), fileName(sheet.timeline_name), 'application/json;charset=utf-8')}>导出给 IAG</Button>
          </div>
        </div>
      </header>

      <main className="workspace">
        <div className="project-header">
          <div className="project-title">
            <CommitField label="工程名称" variant="borderless" placeholder={UNTITLED} maxLength={1024} value={sheet.timeline_name}
              onCommit={(name) => {
                const title = name.trim() || UNTITLED;
                if (title !== sheet.timeline_name) commit({ ...sheet, timeline_name: title });
              }} />
          </div>
          <div className="project-controls">
            <span className="save-state" data-state={saveState} role="status">{{
              idle: '新工程', saving: '正在保存草稿…', error: '草稿保存失败',
              saved: namedDraft(sheet.timeline_name) ? '草稿已存本机' : '草稿待命名',
            }[saveState]}</span>
            <div className="history-actions" role="group" aria-label="草稿与编辑历史">
              <Button type="text" icon={<UndoOutlined aria-hidden="true" />} onClick={undo} disabled={!history.past.length} aria-label="撤销" title="撤销" />
              <Button type="text" icon={<RedoOutlined aria-hidden="true" />} onClick={redo} disabled={!history.future.length} aria-label="重做" title="重做" />
              <Button type="text" icon={<SaveOutlined aria-hidden="true" />} onClick={saveCurrentDraft} disabled={savingName}>保存草稿</Button>
            </div>
            <div className="shortcut-actions" role="group" aria-label="快捷键设置">
              <Select aria-label="快捷键套组" className="shortcut-preset" value={preset} options={PRESET_OPTIONS} onChange={choosePreset} popupMatchSelectWidth={false} virtual={false} />
              <Button type="text" onClick={() => setShortcutHelp(true)}>快捷键</Button>
            </div>
          </div>
        </div>
        {!media && previousFile && <p className="draft-reference">请重新选择本地参考素材「{previousFile}」。</p>}
        <div className="workbench">
          <div className="editing-surface">
            <Stage
              sheet={sheet}
              playback={playback}
              duration={duration}
              media={media}
              mediaRef={mediaRef}
              onMedia={() => inputMedia.current.click()}
              onLink={loadMedia}
              onRemoveMedia={removeMedia}
              onMetadata={handleMetadata}
              onMediaError={handleMediaError}
              onEmbeddedReady={handleEmbeddedReady}
              onDuration={handleDuration}
              onBilibiliSync={handleBilibiliSync}
              onEmbeddedError={handleReferenceError}
              onEmbeddedBlocked={() => message.info('可用 YouTube 视频内的播放键开始播放。')}
              onLocate={locateBilibiliTime}
            />
            <Timeline
              ref={timelineView}
              sheet={sheet}
              playback={playback}
              media={media}
              peaks={media?.peaks}
              selectedId={selectedId}
              zoom={zoom}
              onZoom={setZoom}
              tool={tool}
              onTool={setTool}
              snapping={snapping}
              onSnap={() => setSnapping((value) => !value)}
              shortcuts={SHORTCUT_PRESETS[preset]}
              onSelect={selectCue}
              onEdit={applyCueEdit}
              onSplit={cutCue}
              onAdd={addCue}
              onSeek={playback.seek}
              onColorPattern={openColorPattern}
              onAddLyric={() => openLyric()}
              onEditLyric={openLyric}
              onImportLyrics={() => inputLyrics.current.click()}
              onExportLyrics={(format) => downloadText(exportLyrics(sheet.lyrics, format), fileName(sheet.timeline_name, format))}
            />
          </div>
          <Inspector
            cue={selected}
            sheet={sheet}
            run={run}
            onUpdate={editCue}
            onRemove={() => removeCue()}
            onResize={resize}
            onExample={() => leaveEditor(exampleSheet(), true)}
          />
        </div>
      </main>
      <input hidden ref={inputMedia} type="file" aria-label="选择本地媒体文件" accept="audio/*,video/*,.wav,.mp3,.m4a,.ogg,.flac,.mp4,.webm,.mov,.m4v,.mkv" onChange={openMedia} />
      <input hidden ref={inputProject} type="file" aria-label="选择灯光工程文件" accept=".json,application/json" onChange={openProject} />
      <input hidden ref={inputLyrics} type="file" aria-label="选择歌词文件" accept=".lrc,.srt" onChange={importLyrics} />
      {draftDialog && <DraftNameDialog name={sheet.timeline_name} exiting={draftDialog.exiting} saving={savingName}
        onDismiss={() => setDraftDialog(null)} onConfirm={(name) => persistName(name, draftDialog)} />}
      {shortcutHelp && <ShortcutHelp preset={preset} onClose={() => setShortcutHelp(false)} />}
      <Suspense fallback={<p className="timeline-editor-loading" role="status">正在打开编辑窗口…</p>}>
        {lyricEditor && <LyricEditor lyric={lyricEditor} open={!lyricEditor.closing} onSave={saveLyric} onDelete={deleteLyric}
          onClose={closeLyric} afterClose={() => setLyricEditor(null)} />}
        {colorPattern && <ColorPatternEditor start={colorPattern.start} end={colorPattern.end} replacing={Boolean(colorPattern.replacedId)}
          open={!colorPattern.closing} onSave={saveColorPattern} onClose={closeColorPattern} afterClose={() => setColorPattern(null)} />}
      </Suspense>
    </div>
  );
}
