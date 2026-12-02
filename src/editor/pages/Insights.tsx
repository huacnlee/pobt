// The build editor's Analysis tab: the open build taken apart. Its pages are those registered (src/pro/registry.ts):
// the AI analysis on the user's machine, and Pro's.
import { insightPage } from "../BuildEditor";
import { t } from "../i18n";
import { GroupView } from "./Group";

export function InsightsPage() {
  return <GroupView group="analysis" label={t("tabInsights")} value={insightPage} />;
}
