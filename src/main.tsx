import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './styles/design-tokens.css';
import './styles/application-experience.css';
import MotionSystem from './components/shared/MotionSystem';
import { ThemeProvider } from './components/shared/ThemeContext';
import './styles/theme-overrides.css';
import './styles/help-support.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <>
        <App />
        <MotionSystem />
      </>
    </ThemeProvider>
  </StrictMode>
);
