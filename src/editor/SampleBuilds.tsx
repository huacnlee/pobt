// The web's sample builds, in the build list's card: something to open for who comes with no build of their own.
import { resource, Scroll, signal, Text, View } from "nsh";
import { nsmetry } from "../analytics";
import { type Sample, WEB } from "../on-web";
import { ErrorState, IconButton, SkeletonList } from "../ui";
import { BODY, C } from "../ui/launcher";
import { WASH } from "../ui/motion";
import { t, tr } from "./i18n";
import { build, openBuild, openBuilds, service, switchTo } from "./session";
import { Pob } from "pobt/native";

export const sampleName = (s: Sample) => `${tr(s.ascendancy)} · ${tr(s.skill)}`;
/** Opens a sample; the one opened before shows again, as it was left. */
export async function openSample(s: Sample): Promise<void> {
  const name = sampleName(s);
  const open = openBuilds().list.find((b) => !b.summary.path && b.summary.name === name);
  if (open) await switchTo(open.id);
  else await openBuild(s.code, name);
}
export const loadSamples = async (game: string) => JSON.parse(await WEB.samples(game)) as Sample[];

function SampleRow(props: { sample: Sample; onOpen: () => void }) {
  const s = () => props.sample;
  const hover = signal(false);
  return (
    <View
      role="button"
      accessibilityLabel={sampleName(s())}
      onPress={props.onOpen}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      class={`h-11 flex-row items-center gap-3 pr-3 pl-4 ${WASH}`}
      style={{ backgroundColor: hover() ? "rgba(177,141,78,0.10)" : undefined }}
    >
      <Text class="w-48 truncate" style={{ fontFamily: BODY, fontSize: 14, color: C.gold }}>
        {tr(s().ascendancy)}
      </Text>
      <Text class="flex-1 truncate" style={{ fontFamily: BODY, fontSize: 14, color: C.text }}>
        {tr(s().skill)}
      </Text>
      <Text class="w-20 text-right" style={{ fontFamily: BODY, fontSize: 13, color: C.muted }}>
        {`${t("level")} ${s().level}`}
      </Text>
      <IconButton icon="external-link" size="sm" label={t("sampleSource")} onPress={() => Pob.openUrl(s().source)} />
    </View>
  );
}

export function SampleBuilds(props: { onOpened: () => void }) {
  const samples = resource(() => service.game() ?? undefined, loadSamples);
  const open = (s: Sample) => {
    props.onOpened();
    nsmetry.track("sample_open", { game: service.game() ?? "" });
    void openSample(s).catch((e) => build.error.set(String((e as Error).message ?? e)));
  };
  return (
    <View class="flex-1 gap-2">
      <Text class="px-4" style={{ fontFamily: BODY, fontSize: 13, color: C.muted }}>
        {t("samplesHint")}
      </Text>
      <If
        when={samples()}
        else={
          <If when={samples.error()} else={<View class="px-3"><SkeletonList rows={8} rowClass="h-9" /></View>}>
            {(e) => (
              <View class="flex-1 justify-center">
                <ErrorState message={t("popularFailed")} detail={String(e())} />
              </View>
            )}
          </If>
        }
      >
        {(list) => (
          <Scroll class="flex-1" scrollbar>
            <Each of={list()} key={(s: Sample) => s.id}>{(s) => <SampleRow sample={s()} onOpen={() => open(s())} />}</Each>
          </Scroll>
        )}
      </If>
    </View>
  );
}
