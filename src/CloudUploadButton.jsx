import { useState } from 'react';
import { App, Button } from 'antd';
import { CloudUploadOutlined } from '@ant-design/icons';

export default function CloudUploadButton({ sheet }) {
  const { message } = App.useApp();
  const [Dialog, setDialog] = useState(null);
  const [open, setOpen] = useState(false);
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
    setOpen(true);
  }

  return (
    <>
      <Button icon={<CloudUploadOutlined aria-hidden="true" />} disabled={!sheet.cues.length}
        loading={loading} onClick={showUpload}>上传到云端</Button>
      {Dialog && <Dialog sheet={sheet} open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
