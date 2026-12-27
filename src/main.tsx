import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { logAppError } from './lib/errorLogger'

if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    if (!event.message) return
    void logAppError({
      module: 'Window Error',
      errorMessage: event.message,
      submittedInput: event.filename
        ? { file: event.filename, line: event.lineno, col: event.colno }
        : null,
    })
  })

  window.addEventListener('unhandledrejection', (event) => {
    const msg =
      event.reason instanceof Error
        ? event.reason.message
        : typeof event.reason === 'string'
          ? event.reason
          : 'Unhandled promise rejection'
    void logAppError({
      module: 'Unhandled Promise',
      errorMessage: msg,
    })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Non-fatal: app functions normally even if SW registration fails
    })
  })
}
