// The build editor's Compare tab: the open build against others. Its pages are those registered (src/pro/registry.ts);
// with none, the tab is not shown.
import { comparePage } from "../BuildEditor";
import { t } from "../i18n";
import { GroupView } from "./Group";

export function ComparePage() {
  return <GroupView group="compare" label={t("tabCompare")} value={comparePage} />;
}
