import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App as AntApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import './style.css';
import App from './App.jsx';
import ExtensionInstall from './ExtensionInstall.jsx';

const editorTheme = {
  token: {
    colorPrimary: '#171717',
    colorPrimaryHover: '#343434',
    colorPrimaryActive: '#000000',
    colorPrimaryBg: '#f5f5f5',
    colorText: '#000000',
    colorTextSecondary: '#505050',
    colorTextDescription: '#505050',
    colorTextPlaceholder: '#505050',
    colorBorder: '#767674',
    colorBorderSecondary: '#cccccc',
    colorError: '#a82817',
    colorSuccess: '#1c633a',
    colorWarning: '#76510b',
    colorLink: '#b72f19',
    colorLinkHover: '#171717',
    colorBgMask: 'rgba(0, 0, 0, .56)',
    colorPrimaryBorder: '#767674',
    controlOutline: '#174ecc',
    borderRadius: 0,
    borderRadiusLG: 0,
    borderRadiusSM: 0,
    controlHeight: 36,
    fontFamily: 'var(--type)',
  },
  components: {
    Button: { primaryShadow: 'none', defaultShadow: 'none', dangerShadow: 'none', fontWeight: 500, paddingInline: 12 },
    Modal: { titleFontSize: 24, headerMarginBottom: 20 },
    Slider: { trackBg: '#171717', trackHoverBg: '#343434', handleColor: '#171717', handleActiveColor: '#000000' },
    Select: { optionSelectedBg: '#171717', optionSelectedColor: '#ffffff' },
  },
};

const install = new URLSearchParams(window.location.search).get('install');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ConfigProvider theme={editorTheme} locale={zhCN}>
      <AntApp>{install === null ? <App /> : <ExtensionInstall browser={install} />}</AntApp>
    </ConfigProvider>
  </StrictMode>,
);
