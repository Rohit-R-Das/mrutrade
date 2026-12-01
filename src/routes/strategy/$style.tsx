import { createFileRoute } from "@tanstack/react-router";
import { StrategyDesk } from "@/components/strategy-desk";
import { STYLE_LABEL, type Style } from "@/lib/market/types";

export const Route = createFileRoute("/strategy/$style")({
  component: function StylePage() {
    const { style } = Route.useParams();
    if (!(style in STYLE_LABEL)) {
      return <p className="text-sm">Unknown strategy. Open the strategy list.</p>;
    }
    return <StrategyDesk style={style as Style} />;
  },
});
