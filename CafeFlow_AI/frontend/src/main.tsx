import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {BrowserRouter} from 'react-router-dom';
import App from './App';
import {Overlays} from './ui';
import './style.css';
import './premium.css';
import './typography.css';
import './ios.css';
import './readable.css';

const queryClient = new QueryClient({defaultOptions: {queries: {staleTime: 12000, retry: 1}}});

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename="/CafeFlow_AI/web">
        <Overlays><App/></Overlays>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
