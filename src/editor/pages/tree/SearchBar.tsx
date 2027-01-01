// The passive tree's search: what is typed, how many passives match, and going from one to the next (Enter, Shift+Enter);
// under it the matches by name.
import { effect, type InputRef, Keyboard, keymap, Scroll, signal, Text as Label, View } from "nsh";
import { Input as BaseInput } from "nsh/base";
import { Icon, Row, Text } from "../../../ui";
import { tr } from "../../i18n";
import { Chosen, FLOATING, Tool } from "./controls";
import { tt } from "./strings";

/** How many matches the list shows. */
const RESULTS = 60;

export type Match = { id: number; name: string; allocated: boolean };

export function SearchBar(props: {
  query: string;
  onQuery: (text: string) => void;
  results: Match[];
  /** The match gone to. */
  at: number | null;
  onShow: (id: number) => void;
  onStep: (by: 1 | -1) => void;
  /** Handed what puts the keyboard in the field. */
  focus: (to: () => void) => void;
}) {
  let field: InputRef | undefined;
  const editing = signal(false);
  props.focus(() => {
    field?.focus();
    field?.setSelection(0, props.query.length);
  });
  effect(() => {
    if (!editing()) return;
    return keymap.bind({ "shift+enter": () => props.onStep(-1), escape: () => (props.query ? props.onQuery("") : field?.blur()) }, { forFocus: true });
  });
  const typed = () => props.query.trim();
  const count = () => {
    const n = props.results.length;
    if (!n) return tt("noMatches");
    const i = props.results.findIndex((r) => r.id === props.at);
    return i < 0 ? `${n} ${tt("matches")}` : `${i + 1} / ${n}`;
  };
  return (
    <View class="h-[26px] w-64 flex-row items-center gap-1.5 rounded border border-input bg-background pl-2 focus-within:border-ring">
        <Icon name="search" size="sm" tone="muted" />
        <BaseInput
          ref={(r) => (field = r)}
          value={props.query}
          onChange={(e) => props.onQuery(e.value)}
          onSubmit={() => props.onStep(1)}
          submitBehavior="submit"
          onFocus={() => editing.set(true)}
          onBlur={() => editing.set(false)}
          placeholder={`${tt("searchPlaceholder")} (/)`}
          accessibilityLabel={tt("searchLabel")}
          accessibilityHint={tt("searchHint")}
          autoCapitalize="none"
          autoCorrect={false}
          class="h-6 min-w-0 flex-1 text-xs text-foreground placeholder:text-muted-foreground"
        />
        <If when={typed()}>
          <Label class="shrink-0 font-mono text-xs text-muted-foreground" accessibilityLiveRegion="polite">
            {count()}
          </Label>
          <View class="flex-row">
            <Tool icon="chevron-up" hint={tt("previousMatch")} shortcut={keymap.label("shift+enter")} disabled={!props.results.length} onPress={() => props.onStep(-1)} />
            <Tool icon="chevron-down" hint={tt("nextMatch")} shortcut={keymap.label("enter")} disabled={!props.results.length} onPress={() => props.onStep(1)} />
            <Tool icon="x" hint={tt("clearSearch")} onPress={() => props.onQuery("")} />
          </View>
        </If>
    </View>
  );
}

/** The matches by name, over the tree under the field. */
export function SearchResults(props: { query: string; results: Match[]; at: number | null; onShow: (id: number) => void }) {
  const show = (id: number) => {
    Keyboard.dismiss(); // the page's keys (f, h, a, p) follow the press, not the search
    props.onShow(id);
  };
  return (
      <If when={props.query.trim() && props.results.length}>
        <View class={`absolute top-2 right-3 max-h-80 w-64 ${FLOATING}`}>
          <Scroll>
            <View class="p-1" role="list" accessibilityLabel={tt("results")}>
              <Each of={props.results.slice(0, RESULTS)} key={(r) => r.id}>
                {(r) => (
                  <Row choose class="relative" selected={props.at === r().id} onPress={() => show(r().id)} label={tr(r().name)} hint={r().allocated ? tt("allocated") : undefined}>
                    <Text class="flex-1 truncate">{tr(r().name)}</Text>
                    <If when={r().allocated}>
                      <View class="size-1.5 rotate-45 bg-gold" />
                    </If>
                    <If when={props.at === r().id}>
                      <Chosen />
                    </If>
                  </Row>
                )}
              </Each>
              <If when={props.results.length > RESULTS}>
                <Text variant="caption" tone="muted" class="px-2.5 py-1">
                  {`+${props.results.length - RESULTS} ${tt("more")}`}
                </Text>
              </If>
            </View>
          </Scroll>
        </View>
      </If>
  );
}
