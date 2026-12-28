"use client";

import { Component, type ReactNode } from "react";

type Props = { children: ReactNode; resetKey: string };
type State = { failedKey: string | null };

export class SectionBoundary extends Component<Props, State> {
  state: State = { failedKey: null };

  static getDerivedStateFromError(): Partial<State> {
    return { failedKey: "pending" };
  }

  componentDidCatch() {
    this.setState({ failedKey: this.props.resetKey });
  }

  render() {
    // A failure is scoped to one section: switching sections renders normally again.
    if (this.state.failedKey !== null && this.state.failedKey !== "pending" && this.state.failedKey === this.props.resetKey) {
      return (
        <p role="alert" className="text-sm text-violet-200/80">
          This section couldn&apos;t be displayed. Pick another section on the wheel.
        </p>
      );
    }
    return this.state.failedKey === "pending" ? null : this.props.children;
  }
}
