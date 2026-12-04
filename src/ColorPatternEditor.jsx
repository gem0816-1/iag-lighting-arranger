import { useState } from 'react';
import { Button, Form, InputNumber, Modal, Select, Space } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { COLOR_PATTERNS, DEFAULT_COLOR } from './cue-sheet.js';

const MODES = Object.entries(COLOR_PATTERNS).map(([value, label]) => ({ value, label }));
const PALETTES = {
  '红黄': ['#FF0000', '#FFFF00'],
  '彩虹': ['#FF3355', '#FFAA00', '#F8FC38', '#36DC77', '#399CFF', '#BB70FF'],
  '冷暖': ['#388BFF', '#CC74FF', '#FF9850'],
};

export default function ColorPatternEditor({ start, end, replacing, open, onSave, onClose, afterClose }) {
  const [form] = Form.useForm();
  const [error, setError] = useState('');

  function submit(values) {
    try { onSave(values); }
    catch (failure) { setError(failure.message); }
  }

  return (
    <Modal open={open} title="多色灯效" footer={null} onCancel={onClose} afterClose={afterClose}>
      <Form form={form} name="color-pattern" layout="vertical" onFinish={submit} scrollToFirstError={{ focus: true }}
        initialValues={{ start, end, mode: 'alternate', interval: 0.5, brightness: 100, colors: PALETTES['红黄'] }}>
        <div className="fields-pair timeline-form-fields">
          <Form.Item label="开始时间（秒）" name="start" rules={[{ required: true, message: '请输入开始时间。' }]}>
            <InputNumber min={0} max={86_400} step={0.001} />
          </Form.Item>
          <Form.Item label="结束时间（秒）" name="end" rules={[{ required: true, message: '请输入结束时间。' }]}>
            <InputNumber min={0} max={86_400} step={0.001} />
          </Form.Item>
          <Form.Item label="组合方式" name="mode"><Select options={MODES} virtual={false} /></Form.Item>
          <Form.Item label="每色时长（秒）" name="interval" rules={[{ required: true, message: '请输入每色时长。' }]}>
            <InputNumber min={0.001} max={86_400} step={0.1} />
          </Form.Item>
          <Form.Item label="亮度（%）" name="brightness" rules={[{ required: true, message: '请输入亮度。' }]}>
            <InputNumber min={0} max={100} precision={0} />
          </Form.Item>
        </div>
        <fieldset className="pattern-palette">
          <legend>颜色顺序</legend>
          <Space wrap aria-label="配色预设" role="group">
            {Object.entries(PALETTES).map(([label, colors]) => (
              <Button size="small" key={label} onClick={() => form.setFieldValue('colors', colors.slice())}>{label}</Button>
            ))}
          </Space>
          <Form.List name="colors">
            {(fields, { add, remove }) => <div className="pattern-colors">
              {fields.map(({ key, name }) => (
                <div className="pattern-color-row" key={key}>
                  <Form.Item name={name} label={`颜色 ${name + 1}`}>
                    <input type="color" className="pattern-color" />
                  </Form.Item>
                  {fields.length > 2 && <Button size="small" type="text" icon={<DeleteOutlined aria-hidden="true" />}
                    aria-label={`移除颜色 ${name + 1}`} onClick={() => remove(name)} />}
                </div>
              ))}
              <Button size="small" icon={<PlusOutlined aria-hidden="true" />} disabled={fields.length >= 8} onClick={() => add(DEFAULT_COLOR)}>添加颜色</Button>
            </div>}
          </Form.List>
        </fieldset>
        {error && <p role="alert" className="timeline-form-error">{error}</p>}
        <Space wrap>
          <Button type="primary" htmlType="submit">{replacing ? '替换选中灯效' : '生成灯效'}</Button>
          <Button onClick={onClose}>取消</Button>
        </Space>
      </Form>
    </Modal>
  );
}
