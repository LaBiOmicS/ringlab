import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './index.css';
import App from './App';
import { ThemeProvider } from './lib/design-system/ThemeProvider';
import { ToastProvider } from './components/glass/ToastContainer';
import { ErrorBoundary } from './components/glass/ErrorBoundary';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <ErrorBoundary>
          <a href="#main-content" className="skip-link">
            Pular para o conteúdo
          </a>
          <div id="main-content">
            <App />
          </div>
        </ErrorBoundary>
      </ToastProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
