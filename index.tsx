import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import './styles/tailwind.css';
import './styles/global.css';
import App from './App';
import ErrorBoundary from './components/ui/ErrorBoundary';

const isDevIntimacyPreview =
  import.meta.env.DEV
  && typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('preview') === 'intimacy-boundary';

const IntimacyBoundaryPreview = React.lazy(() => import('./components/features/Social/IntimacyBoundaryPreview'));

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      {isDevIntimacyPreview ? (
        <Suspense fallback={<div className="p-6 text-sm text-stone-500">正在加载预览...</div>}>
          <IntimacyBoundaryPreview />
        </Suspense>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </React.StrictMode>
);
