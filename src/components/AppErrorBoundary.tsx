import { Component, type ErrorInfo, type ReactNode } from 'react'
import { logAppError } from '../lib/errorLogger'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void logAppError({
      module: 'Runtime Crash',
      errorMessage: error?.message || 'Unexpected render error',
      submittedInput: info?.componentStack
        ? { componentStack: info.componentStack.slice(0, 300) }
        : null,
    })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f4f7f6] flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-[#e2e9e6] rounded-xl p-6 shadow-sm space-y-3 text-center">
            <h1 className="text-lg font-bold text-[#0d2621]">Something went wrong</h1>
            <p className="text-xs text-[#60746d]">
              This error has been logged for support. Reload the page to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#0d2621] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163830] cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
