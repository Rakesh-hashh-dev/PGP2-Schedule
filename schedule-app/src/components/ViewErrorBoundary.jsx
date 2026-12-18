import { Component } from "react";
import { isChunkLoadError, isOffline } from "../lib/chunkErrors.js";

// Wraps one lazily-loaded view. A chunk that can't load (usually: offline and
// the view isn't precached — Split, Compare, Wrapped, Admin, …) shows an inline
// "needs a connection" card instead of tearing down the whole app. Online chunk
// errors and genuine crashes are rethrown to RootErrorBoundary, which owns the
// stale-build purge + reload.
export default class ViewErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error, offlineChunk: isChunkLoadError(error) && isOffline() };
  }

  componentDidCatch() {
    if (!this.state.offlineChunk) return;
    this.onOnline = () => this.retry();
    if (!isOffline()) {
      this.retry();
      return;
    }
    window.addEventListener("online", this.onOnline, { once: true });
  }

  componentDidUpdate(prev) {
    // Navigating to another view clears the error so the rest of the app works.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.clear();
  }

  componentWillUnmount() {
    if (this.onOnline) window.removeEventListener("online", this.onOnline);
  }

  clear = () => {
    if (this.onOnline) window.removeEventListener("online", this.onOnline);
    this.onOnline = null;
    this.setState({ error: null, offlineChunk: false, stillOffline: false });
  };

  // React.lazy memoises a failed import, so re-rendering can't retry it. Once
  // online, a plain reload (no cache purge) lands back on this view via ?view=.
  retry = () => {
    if (isOffline()) { this.setState({ stillOffline: true }); return; }
    window.location.reload();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!this.state.offlineChunk) throw error;
    return (
      <div className="view-offline-card" role="alert">
        <p className="view-offline-title">Needs a connection</p>
        <p className="view-offline-sub">This page hasn't been saved for offline use yet. Your schedule still works offline.</p>
        {this.state.stillOffline && <p className="view-offline-sub" aria-live="polite">Still offline. It will load by itself when you reconnect.</p>}
        <button type="button" className="view-offline-retry" onClick={this.retry}>Retry</button>
      </div>
    );
  }
}
