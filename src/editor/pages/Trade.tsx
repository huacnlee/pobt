// The build editor's Trade tab: the open build against the trade sites. Its pages are those registered
// (src/pro/registry.ts); with none, the tab is not shown.
import { tradePage } from "../BuildEditor";
import { t } from "../i18n";
import { GroupView } from "./Group";

export function TradePage() {
  return <GroupView group="trade" label={t("tabTrade")} value={tradePage} />;
}
