import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { AuthProvider } from './context/AuthContext';
import { loadCardCatalog } from './services/cards';
import './styles/global.less';

async function bootstrap(): Promise<void> {
  await loadCardCatalog();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>,
  );
}

bootstrap().catch((err: unknown) => {
  console.error('Failed to boot:', err);
});
