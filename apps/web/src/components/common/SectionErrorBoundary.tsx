import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@oryven/ui";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface SectionErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  description?: string;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class SectionErrorBoundary extends Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  override state: SectionErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  static getDerivedStateFromError(error: unknown): SectionErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : "Unexpected rendering error.",
    };
  }

  override componentDidCatch(_error: unknown, _info: ErrorInfo) {
    // Error captured in state for graceful fallback UI.
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: null });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <Card className="border-state-crimson/35 bg-state-crimson/10">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-state-crimson-pale">
              <AlertTriangle aria-hidden="true" className="h-4 w-4 text-state-crimson-soft" />
              {this.props.title ?? "Unable to render section"}
            </CardTitle>
            <CardDescription className="text-state-crimson-pale/80">
              {this.props.description ??
                "An unexpected error occurred while displaying this section."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {this.state.errorMessage && (
              <p className="font-mono text-xs text-state-crimson-pale/90">
                {this.state.errorMessage}
              </p>
            )}
            <Button type="button" size="sm" variant="secondary" onClick={this.handleReset}>
              <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
              Retry
            </Button>
          </CardContent>
        </Card>
      );
    }

    return this.props.children;
  }
}
