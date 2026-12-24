import React from 'react';
import { createRoot } from 'react-dom/client';
import './vinacore-ui/styles/vinacore-responsive.css';
import './styles.css';
import './dashboard.css';
import { App } from './App';
import { VinaI18nProvider } from './vinacore-ui';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <VinaI18nProvider>
      <App />
    </VinaI18nProvider>
  </React.StrictMode>
);
