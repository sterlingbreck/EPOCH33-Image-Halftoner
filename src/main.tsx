import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Self-hosted so the tool makes no third-party requests and works offline
import '@fontsource-variable/dm-sans'
import '@fontsource/instrument-serif'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
