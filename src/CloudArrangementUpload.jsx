import { useRef, useState } from 'react';
import { Button, Form, Input, Modal, Space } from 'antd';
import { cloudUploadConfig } from './cloud-upload.js';
import { cueDocument } from './cue-sheet.js';

const UPLOAD_LIMIT = 4 * 1024 * 1024 + 8 * 1024;
const PROJECT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const config = cloudUploadConfig(import.meta.env.VITE_IAG_CLOUD_URL, window.location.href);

const uploadErrors = {
  400: '工程或登录信息格式有误。请检查账号、密钥和灯效设置。',
  401: '账号或登录密钥有误。',
  403: '云端未允许当前编排器访问。请联系部署者核对网页来源。',
  404: '找不到上传接口。请联系部署者核对管理 API 地址。',
  405: '这个地址不接收上传。请使用管理 API 地址。',
  408: '上传超时，可以再试一次。',
  409: '这个账号的云端空间已满，请联系服务管理员。',
  413: '工程超过云端大小限制。你仍可导出文件。',
  415: '云端无法读取上传格式。请确认使用当前版本的编排器。',
  429: '尝试次数过多，请稍后再试。',
};

export default function CloudArrangementUpload({ sheet, open, onClose }) {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState('');
  const requestActive = useRef(false);

  async function upload({ openId, secret }) {
    if (!config || requestActive.current || saved) return;
    requestActive.current = true;
    setBusy(true);
    setStatus('正在上传…');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const body = JSON.stringify({ openId: openId.trim(), secret, project: cueDocument(sheet) });
      if (new Blob([body]).size > UPLOAD_LIMIT) {
        setStatus(uploadErrors[413]);
        return;
      }
      const response = await fetch(config.uploadUrl, {
        method: 'POST',
        mode: 'cors',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      });
      if (!response.ok) {
        setStatus(uploadErrors[response.status] || '云端服务暂不可用，请稍后重试。');
        return;
      }
      const result = await response.json().catch(() => null);
      if (controller.signal.aborted) throw controller.signal.reason;
      const data = result?.data;
      if (response.status !== 200 || result?.code !== 200 || typeof data?.id !== 'string' ||
          !PROJECT_ID.test(data.id) || typeof data.name !== 'string' || !data.name.trim() ||
          !Number.isSafeInteger(data.created_at) || data.created_at <= 0) {
        setStatus('云端返回的格式有误。请联系部署者核对管理 API 地址。');
        return;
      }
      form.resetFields(['secret']);
      setSaved(true);
      setStatus(`已保存到云端「${data.name}」。用上传时的发布账号进入编排管理页，确认工程已启用并「公开到 App」。手机随后可在「编排 → 云端工程」刷新并下载。`);
    } catch {
      setStatus(controller.signal.aborted ? uploadErrors[408] : '连接云端失败。请检查网络，或联系部署者确认当前网页来源已放行。');
    } finally {
      window.clearTimeout(timer);
      requestActive.current = false;
      setBusy(false);
    }
  }

  if (!config) {
    return (
      <Modal title="上传到云端" open={open} onCancel={onClose}
        footer={<Button type="primary" onClick={onClose}>关闭</Button>}>
        <p>此编排器的云端上传尚未配置。可先「导出给 IAG」，再在编排管理页上传文件。</p>
      </Modal>
    );
  }

  return (
    <Modal title="上传到云端" open={open} destroyOnHidden footer={null}
      keyboard={!busy} mask={{ closable: !busy }} closable={!busy} onCancel={onClose}
      afterClose={() => { setSaved(false); setStatus(''); }}>
      <Form form={form} name="cloud-upload" aria-label="上传到云端" method="post" action={config.uploadUrl}
        layout="vertical" clearOnDestroy disabled={busy || saved} scrollToFirstError={{ focus: true }} onFinish={upload}>
        {!saved && <p className="cloud-upload-note">要把工程发到 App，请用发布账号上传。保存后在编排管理页启用并公开工程。</p>}
        <Form.Item label="IAG 账号（openId）" name="openId" rules={[
          { required: true, whitespace: true, message: '请输入 IAG 账号。' },
        ]}>
          <Input name="openId" autoComplete="username" autoCorrect="off" autoCapitalize="none" spellCheck={false} maxLength={128} />
        </Form.Item>
        <Form.Item label="登录密钥" name="secret" validateTrigger="onBlur" rules={[
          { required: true, message: '请输入 IAG 登录密钥。' },
          { min: 12, max: 256, message: '登录密钥须为 12–256 个字符。' },
        ]}>
          <Input.Password name="secret" autoComplete="current-password" maxLength={512} visibilityToggle={false} />
        </Form.Item>
        <div className="cloud-upload-status" role="status">{status}</div>
        <Space wrap>
          {!saved && <Button htmlType="submit" type="primary" loading={busy} disabled={busy}>确认上传</Button>}
          {saved && config.adminUrl &&
            <Button type="primary" href={config.adminUrl} target="_blank" rel="noopener noreferrer" disabled={false}>打开编排管理页</Button>}
          <Button htmlType="button" disabled={busy} onClick={onClose}>{saved ? '关闭' : '取消'}</Button>
        </Space>
      </Form>
    </Modal>
  );
}
