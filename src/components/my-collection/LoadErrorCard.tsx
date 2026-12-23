import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

/**
 * Shown when a My Collection list fails to load. A failed request must never
 * look like an empty list, or users think their saved work is gone.
 */
export default function LoadErrorCard({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Card role="alert" className="p-8 text-center border-dashed">
      <AlertTriangle className="w-10 h-10 mx-auto text-amber-500 mb-3" aria-hidden="true" />
      <h3 className="font-medium mb-1">Couldn't load {what}</h3>
      <p className="text-sm text-muted-foreground mb-4">Your data is safe. Check your connection and try again.</p>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCw className="w-4 h-4 mr-1" /> Try again
      </Button>
    </Card>
  );
}
