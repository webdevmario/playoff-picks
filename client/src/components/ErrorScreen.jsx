import React from "react";
import { Button, Card } from "./ui.jsx";

/** Shown instead of a blank page when the page breaks. */
export class ErrorScreen extends React.Component {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="flex min-h-screen items-center justify-center px-6">
        <Card className="w-full max-w-sm px-6 py-12 text-center">
          <h1 className="text-base font-semibold text-ink">This page didn't open</h1>
          <p className="mb-4 mt-1 text-sm text-muted" role="alert">
            Something went wrong on this page. Your saved picks are safe.
          </p>
          <Button onClick={() => window.location.reload()}>Open it again</Button>
        </Card>
      </main>
    );
  }
}
