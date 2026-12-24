import { Component, createElement } from "react";
import { AlertTriangle } from "lucide-react";
import { captureException } from "../lib/sentry.js";

// Keeps one broken admin panel from taking the whole admin page down with it.
class AdminCardBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error) {
    console.error(`[Admin] ${this.props.title} failed to render`, error);
    captureException(error, { extra: { adminCard: this.props.title } });
  }

  render() {
    if (!this.state.error) return this.props.children;
    const { title, group } = this.props;
    return (
      <section className={`admin-card admin-span-all${group ? ` admin-g-${group}` : ""} admin-card-failed`} role="alert">
        <AlertTriangle size={18} aria-hidden="true" />
        <div><strong>{title} could not be shown</strong><p>The rest of the admin page still works.</p></div>
        <button type="button" className="admin-btn outline" onClick={() => this.setState({ error: null })}>Try again</button>
      </section>
    );
  }
}

// `group` is the admin tab the panel belongs to, so its error card is hidden on
// the other tabs exactly like the panel itself.
export default function guardCard(Panel, title, group) {
  return function GuardedAdminCard(props) {
    return <AdminCardBoundary title={title} group={group}>{createElement(Panel, props)}</AdminCardBoundary>;
  };
}
