import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@oryven/ui";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";

interface SectionErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  description?: string;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

function LocalizedErrorFallback({
  title,
  description,
  errorMessage,
  onReset,
}: {
  title?: string;
  description?: string;
  errorMessage: string | null;
  onReset: () => void;
}) {
  const { t } = useI18n();
  return (
    <Card className="border-state-crimson/35 bg-state-crimson/10">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-state-crimson-pale">
          <AlertTriangle aria-hidden="true" className="h-4 w-4 text-state-crimson-soft" />
          {title ?? t("errorBoundary.title")}
        </CardTitle>
        <CardDescription className="text-state-crimson-pale/80">
          {description ?? t("errorBoundary.description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {errorMessage && (
          <p className="font-mono text-xs text-state-crimson-pale/90">{errorMessage}</p>
        )}
        <Button type="button" size="sm" variant="secondary" onClick={onReset}>
          <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
          {t("common.retry")}
        </Button>
      </CardContent>
    </Card>
  );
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
      errorMessage: error instanceof Error ? error.message : null,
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
        <LocalizedErrorFallback
          title={this.props.title}
          description={this.props.description}
          errorMessage={this.state.errorMessage}
          onReset={this.handleReset}
        />
      );
    }

    return this.props.children;
  }
}
