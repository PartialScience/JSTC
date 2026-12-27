import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';

import { App } from './App';
import { startAutosave } from './state/autosave';
import './styles.css';

// Pick up the session from before a refresh, and keep saving it.
startAutosave();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Analytics />
  </StrictMode>,
);
