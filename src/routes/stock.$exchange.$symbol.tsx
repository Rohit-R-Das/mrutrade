import { createFileRoute } from "@tanstack/react-router";
import { StockWorkspace } from "@/components/stock-workspace";

export const Route = createFileRoute("/stock/$exchange/$symbol")({
  component: function StockPage() {
    const { exchange, symbol } = Route.useParams();
    return <StockWorkspace exchange={exchange} symbol={symbol} />;
  },
});
