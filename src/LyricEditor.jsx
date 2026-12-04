import { useState } from 'react';
import { Button, Form, Input, InputNumber, Modal, Space } from 'antd';
import { MAX_LYRIC_MS, MAX_LYRIC_TEXT } from './lyrics.js';

export default function LyricEditor({ lyric, open, onSave, onDelete, onClose, afterClose }) {
  const [error, setError] = useState('');

  function submit({ start, end, text }) {
    try {
      onSave({ id: lyric.id, startMs: Math.round(start * 1000), endMs: Math.round(end * 1000), text });
    } catch (failure) {
      setError(failure.message);
    }
  }

  return (
    <Modal open={open} title={lyric.id ? '编辑歌词' : '添加歌词'} footer={null} onCancel={onClose} afterClose={afterClose}>
      <Form name="lyric" layout="vertical" onFinish={submit} scrollToFirstError={{ focus: true }}
        initialValues={{ start: lyric.startMs / 1000, end: lyric.endMs / 1000, text: lyric.text }}>
        <Form.Item label="歌词文本" name="text" rules={[{ required: true, whitespace: true, message: '请输入歌词。' }]}>
          <Input.TextArea rows={3} maxLength={MAX_LYRIC_TEXT} autoFocus />
        </Form.Item>
        <div className="fields-pair timeline-form-fields">
          <Form.Item label="开始时间（秒）" name="start" rules={[{ required: true, message: '请输入开始时间。' }]}>
            <InputNumber min={0} max={MAX_LYRIC_MS / 1000} step={0.001} />
          </Form.Item>
          <Form.Item label="结束时间（秒）" name="end" rules={[{ required: true, message: '请输入结束时间。' }]}>
            <InputNumber min={0} max={MAX_LYRIC_MS / 1000} step={0.001} />
          </Form.Item>
        </div>
        {error && <p role="alert" className="timeline-form-error">{error}</p>}
        <Space wrap>
          <Button type="primary" htmlType="submit">保存歌词</Button>
          <Button onClick={onClose}>取消</Button>
          {lyric.id && <Button danger onClick={() => onDelete(lyric.id)}>删除歌词</Button>}
        </Space>
      </Form>
    </Modal>
  );
}
