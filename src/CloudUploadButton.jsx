import { useState } from 'react';
import { App, Button } from 'antd';
import { CloudUploadOutlined } from '@ant-design/icons';

export default function CloudUploadButton({ sheet, referenceVideo, onAssociate }) {
  const { message } = App.useApp();
  const [Dialog, setDialog] = useState(null);
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [loading, setLoading] = useState(false);

  async function showUpload() {
    if (!Dialog) {
      setLoading(true);
      try {
        const module = await import('./CloudArrangementUpload.jsx');
        setDialog(() => module.default);
      } catch {
        message.error('暂时无法打开上传窗口，请重试。');
        return;
      } finally {
        setLoading(false);
      }
    }
    setSession((current) => current + 1);
    setOpen(true);
  }

  return (
    <>
      <Button icon={<CloudUploadOutlined aria-hidden="true" />} disabled={!sheet.cues.length}
        loading={loading} onClick={showUpload}>上传到云端</Button>
      {Dialog && <Dialog key={session} sheet={sheet} referenceVideo={referenceVideo} onAssociate={onAssociate} open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
