import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import './index.css';
import { AuthProvider } from './lib/auth';
import { isConfigured } from './lib/supabase';
import { arrivedViaShare } from './lib/util';
import { SetupPage } from './pages/SetupPage';

arrivedViaShare(); // remember the ?ref=share flag before the URL changes

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isConfigured ? (
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    ) : (
      // No backend is connected, so say so instead of showing an empty app.
      <SetupPage />
    )}
  </StrictMode>,
);
