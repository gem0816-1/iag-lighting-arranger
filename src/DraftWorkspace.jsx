import { useCallback, useEffect, useRef, useState } from 'react';
import { App as AntApp, Button } from 'antd';
import { FileAddOutlined, FolderOpenOutlined, FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons';
import { exampleSheet, formatTime, makeSheet, parseSheet } from './cue-sheet.js';
import { listDrafts, loadDraft, namedDraft, newDraft, saveDraft, UNTITLED } from './draft-store.js';

const dateLabel = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
const AUTOSAVE_DELAY = 180;

export async function readProjectFile(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('工程文件超过 20 MB。');
  return parseSheet(await file.text());
}

export function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /></span><h1><b>IAG</b> 灯光编排</h1></div>;
}

export async function toggleFullscreen(message) {
  if (!document.fullscreenEnabled) return;
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    message.warning('浏览器未能切换全屏。');
  }
}

export function FullscreenButton() {
  const { message } = AntApp.useApp();
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return <Button type="text" icon={fullscreen ? <FullscreenExitOutlined aria-hidden="true" /> : <FullscreenOutlined aria-hidden="true" />}
    onClick={() => toggleFullscreen(message)}>{fullscreen ? '退出全屏' : '全屏'}</Button>;
}

export default function DraftWorkspace({ Editor }) {
  const { message } = AntApp.useApp();
  const [active, setActive] = useState(null);
  const [drafts, setDrafts] = useState(null);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const fileInput = useRef(null);
  const request = useRef(0);
  const clipboard = useRef(null);

  useEffect(() => {
    if (active) return;
    let cancelled = false;
    listDrafts().then(
      (entries) => { if (!cancelled) { setDrafts(entries); setFailed(false); } },
      () => { if (!cancelled) { setDrafts([]); setFailed(true); } },
    );
    return () => { cancelled = true; };
  }, [active]);

  function start(sheet, keep = false) {
    request.current += 1;
    setOpening(false);
    setActive(sheet ? { ...newDraft(sheet), keep } : null);
  }

  async function resume(id) {
    const current = ++request.current;
    setOpening(true);
    try {
      const stored = await loadDraft(id);
      if (request.current === current) setActive({ ...stored, keep: true });
    } catch (error) {
      if (request.current === current) message.error(error.message);
    } finally {
      if (request.current === current) setOpening(false);
    }
  }

  async function importFile(event) {
    const file = event.currentTarget.files[0];
    event.currentTarget.value = '';
    if (!file) return;
    const current = ++request.current;
    try {
      const sheet = await readProjectFile(file);
      if (current === request.current) start(sheet, true);
    } catch (error) {
      if (current === request.current) message.error(error.message);
    }
  }

  if (active) return <Editor key={active.id} draft={active} onSwitch={start} clipboard={clipboard} />;

  return (
    <div className="editor">
      <header className="app-bar"><div className="app-bar-inner">
        <Brand />
        <FullscreenButton />
      </div></header>
      <main className="draft-start">
        <div className="draft-start-heading">
          <div><h2>草稿</h2><p>草稿保存在此浏览器，可随时继续编辑。</p></div>
          <div className="draft-start-actions">
            <Button onClick={() => start(exampleSheet(), true)}>加载示例工程</Button>
            <Button icon={<FolderOpenOutlined aria-hidden="true" />} onClick={() => fileInput.current.click()}>打开工程</Button>
            <Button type="primary" icon={<FileAddOutlined aria-hidden="true" />} onClick={() => start(makeSheet())}>新建</Button>
          </div>
        </div>
        <input hidden ref={fileInput} type="file" aria-label="选择灯光工程文件" accept=".json,application/json" onChange={importFile} />
        {drafts === null ? <p role="status" className="draft-empty">正在读取草稿…</p> : failed
          ? <p role="alert" className="draft-empty">无法读取本机草稿。可以打开之前导出的工程文件。</p>
          : !drafts.length ? <p className="draft-empty">还没有草稿。新建一个编排，或打开已有工程。</p>
          : (
            <ul className="draft-list" aria-label="本机草稿">
              {drafts.map((draft) => (
                <li key={draft.id}>
                  <div>
                    <strong>{namedDraft(draft.name) ? draft.name : UNTITLED}</strong>
                    <p>{dateLabel.format(draft.updatedAt)} · {formatTime(draft.duration)} · {draft.cues} 个灯效</p>
                  </div>
                  <Button disabled={opening} aria-label={`继续编辑 ${draft.name || UNTITLED}`}
                    onClick={() => resume(draft.id)}>继续编辑</Button>
                </li>
              ))}
            </ul>
          )}
      </main>
    </div>
  );
}

export function DraftNameDialog({ name, exiting, saving, onConfirm, onDismiss }) {
  const dialog = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="editor-dialog" aria-labelledby="draft-name-title" onClose={onDismiss}
      onCancel={(event) => { if (saving) event.preventDefault(); }}>
      <h2 id="draft-name-title">保存草稿</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get('draft-name').trim();
        if (!namedDraft(value)) {
          setError('请为草稿输入一个名称。');
          return;
        }
        setError('');
        onConfirm(value);
      }}>
        <label>草稿名称<input name="draft-name" maxLength={1024} required autoFocus defaultValue={namedDraft(name) ? name : ''} /></label>
        {error && <p role="alert" className="draft-error">{error}</p>}
        <div className="dialog-buttons">
          <Button autoInsertSpace={false} disabled={saving} onClick={() => dialog.current.close()}>取消</Button>
          <Button type="primary" htmlType="submit" loading={saving} disabled={saving}>{exiting ? '保存并退出' : '保存草稿'}</Button>
        </div>
      </form>
    </dialog>
  );
}

export function useDraftSave(draft, onConflict) {
  const [saveState, setSaveState] = useState(draft.revision ? 'saved' : 'idle');
  const location = useRef({ id: draft.id, revision: draft.revision });
  const pending = useRef(null);
  const tail = useRef(Promise.resolve(true));
  const timer = useRef(null);
  const mounted = useRef(true);
  const changed = useRef(0);

  const flush = useCallback((snapshot) => {
    clearTimeout(timer.current);
    if (snapshot) pending.current = { snapshot, stamp: ++changed.current };
    const task = pending.current;
    if (!task) return tail.current;
    pending.current = null;
    if (mounted.current) setSaveState('saving');
    tail.current = tail.current.then(async () => {
      try {
        let entry;
        try {
          entry = await saveDraft({ ...task.snapshot, ...location.current });
        } catch (error) {
          if (error?.name !== 'DraftConflict') throw error;
          const copy = newDraft(task.snapshot.sheet);
          entry = await saveDraft({ ...task.snapshot, id: copy.id, revision: 0 });
          if (mounted.current) onConflict();
        }
        location.current = { id: entry.id, revision: entry.revision };
        if (mounted.current && changed.current === task.stamp) setSaveState('saved');
        return true;
      } catch {
        if (mounted.current && changed.current === task.stamp) setSaveState('error');
        return false;
      }
    });
    return tail.current;
  }, [onConflict]);

  const queue = useCallback((snapshot) => {
    pending.current = { snapshot, stamp: ++changed.current };
    setSaveState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, AUTOSAVE_DELAY);
  }, [flush]);

  useEffect(() => {
    mounted.current = true;
    if (pending.current) timer.current = setTimeout(flush, AUTOSAVE_DELAY);
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
    };
  }, [flush]);
  return { saveState, queue, flush };
}
