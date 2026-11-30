import { Component, type ReactNode } from 'react';
import { reportError } from '../lib/errorReporting';

export class ErrorBoundary extends Component<{ children: ReactNode; area?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: Error) { reportError(`${err.name}: ${err.message}`, this.props.area ?? 'page'); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center" role="alert">
        <h1 className="text-xl font-bold text-white">Something went wrong on this page</h1>
        <p className="mt-2 text-sm text-haze-400">The error has been reported. Your saved data is safe.</p>
        <button className="btn-primary mt-6" onClick={() => { this.setState({ failed: false }); location.reload(); }}>Reload</button>
      </div>
    );
  }
}
