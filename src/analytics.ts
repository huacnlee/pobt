import { appInfo } from "nsh";
import { createNsMetry } from "nsmetry";
import { Pob } from "pobt/native";

/** POBT's usage analytics (NsMetry): screen views and a few counted actions, with no builds, names or paths in
 * them. Development builds (`nsh run`, `nsh test`) and scripted benches (POBT_BENCH) send nothing. */
export const nsmetry = createNsMetry({
  endpoint: "https://nsmetry.huacnlee-account.workers.dev",
  site: "pobt",
  persistUserId: true,
  disabled: appInfo().development || !!Pob.devEnv("POBT_BENCH"),
});
