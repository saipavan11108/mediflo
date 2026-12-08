import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertOctagon, RotateCcw } from 'lucide-react';
import { getSafeUserErrorMessage } from '../../utils/errors';

interface ErrorBoundaryProps {
  children: ReactNode;
  sectionName?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Route- and application-level React error boundary preventing uncaught runtime
 * errors from blanking out the entire workspace.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: getSafeUserErrorMessage(error),
    };
  }

  public override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error details stay sanitized in UI state; never log sensitive user tokens.
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  public override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <section
        role="alert"
        aria-live="assertive"
        className="mx-auto my-12 max-w-lg rounded-lg border border-[#E2E6EC] bg-white p-6"
      >
        <div className="flex items-start gap-3">
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-[#0F172A]">
              {this.props.sectionName
                ? `Unable to load ${this.props.sectionName}`
                : 'Something went wrong'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#526071]">
              {this.state.message || 'An unexpected display error occurred.'}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#0F5C5C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0B4747] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      </section>
    );
  }
}
