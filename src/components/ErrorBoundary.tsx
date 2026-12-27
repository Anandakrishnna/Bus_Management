import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { reportAppError } from '../lib/errorLogger'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void reportAppError({
      context: 'react_render',
      message: `${error?.message || 'Render error'}${info?.componentStack ? ' (UI component)' : ''}`,
    })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f4f7f6] flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-[#e2e9e6] rounded-xl p-6 shadow-sm space-y-4 text-center">
            <div className="mx-auto h-11 w-11 rounded-xl bg-[#fef2f2] text-[#b91c1c] flex items-center justify-center">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#0d2621]">Something went wrong</h1>
              <p className="text-xs text-[#60746d] mt-1">
                {this.state.message || 'Please reload the page to continue.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0d2621] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163830] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reload Page</span>
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
