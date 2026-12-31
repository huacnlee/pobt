// The build list's Characters: every account's characters of the game, each with the build made from it. One is opened
// as a build, or its build updated, on a press; its other ways are in its menu.
import { Clipboard, type ContextMenuEvent, Scroll, signal, View } from "nsh";
import { ContextMenu, DropdownMenu, type Item } from "../ui/context-menu";
import { accountLabel, accountStrings } from "../accounts";
import { everyBuild, loadEveryBuild, usedAgo } from "../editor/BuildPicker";
import { ClassThumb } from "../editor/ClassArt";
import { language, t, tr } from "../editor/i18n";
import { build, type Game } from "../editor/session";
import { Button, confirm, Empty, IconButton, Text, toast } from "../ui";
import { BODY, C } from "../ui/launcher";
import { WASH } from "../ui/motion";
import { AddCharacters } from "./AddCharacters";
import { buildsOf, loadLinks } from "./links";
import { charactersOf, codeOf, forgetAccount, importCharacter, keyOf, linkTo, loadAccounts, openCharacter, type Owned, reading, refreshAccount, updateBuildAt } from "./store";
import { ch } from "./strings";

/** The dialog that adds characters, open (the list's button, the app's ways to it). */
export const adding = signal(false);

const nameOf = (path: string) => path.replace(/^.*[\\/]/, "").replace(/\.xml$/i, "");

function CharacterRow(props: { owned: Owned; made?: string; onOpen: () => void; onUpdate: () => void; menu: () => Item[] }) {
  const c = () => props.owned.character;
  const hover = signal(false);
  const mine = () => (reading()?.what === keyOf(props.owned) ? reading() : null);
  const where = () => [accountStrings(language()).realms[props.owned.account.realm], c().league].filter(Boolean).join(" · ");
  return (
    <View
      role="button"
      accessibilityLabel={c().name}
      onPress={() => (props.made ? props.onUpdate() : props.onOpen())}
      onContextMenu={(e: ContextMenuEvent) => void ContextMenu.popup(props.menu(), e.pagePosition)}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      class={`h-12 flex-row items-center gap-3 pr-3 pl-3 ${WASH}`}
      style={{ backgroundColor: hover() ? "rgba(255,255,255,0.05)" : undefined }}
      testID={`character-${c().name}`}
    >
      <ClassThumb name={c().class} width={32} height={32} />
      <View class="min-w-0 flex-1">
        <Text class="truncate" style={{ fontFamily: BODY, fontSize: 14, color: C.text }}>
          {c().name}
        </Text>
        <If when={props.made}>
          {(made) => (
            <Text class="truncate" style={{ fontFamily: BODY, fontSize: 12, color: C.muted }}>
              {ch("madeInto", { name: nameOf(made()) })}
            </Text>
          )}
        </If>
      </View>
      <Text class="w-36 truncate" style={{ fontFamily: BODY, fontSize: 13, color: C.gold }}>
        {tr(c().class ?? "")}
      </Text>
      <Text class="w-16 text-right" style={{ fontFamily: BODY, fontSize: 13, color: C.muted }}>
        {`${t("level")} ${c().level}`}
      </Text>
      <View class="w-44 items-end">
        <Text class="truncate" style={{ fontFamily: BODY, fontSize: 12, color: C.muted }}>
          {where()}
        </Text>
        <Text class="truncate" style={{ fontFamily: BODY, fontSize: 11, color: C.dim }}>
          {usedAgo((c().lastLoginTime ?? props.owned.account.updated ?? 0) * 1000)}
        </Text>
      </View>
      <View class="w-36 items-end">
        <Button
          label={mine() ? mine()!.step || "…" : ch(props.made ? "update" : "open")}
          size="sm"
          variant="outline"
          busy={!!mine()}
          disabled={!!reading()}
          onPress={() => (props.made ? props.onUpdate() : props.onOpen())}
        />
      </View>
      <DropdownMenu trigger={<IconButton icon="chevron-down" label={c().name} testID={`character-menu-${c().name}`} />} items={props.menu} />
    </View>
  );
}

/** `query`: what the list's search is for; `onOpened`: a build opens (the editor shows it). */
export function CharacterList(props: { game: Game; query: string; onOpened: () => void; onListed: () => void }) {
  loadAccounts();
  void loadLinks();
  void loadEveryBuild();
  const shown = () => {
    const q = props.query.trim().toLowerCase();
    return charactersOf(props.game).filter((o) => !q || [o.character.name, o.character.class, tr(o.character.class ?? ""), o.character.league].some((s) => s?.toLowerCase().includes(q)));
  };
  /** The build made from a character, still in the builds folder; the last opened or written of several. */
  const made = (o: Owned) => {
    const paths = buildsOf(linkTo(o));
    return everyBuild()
      .filter((b) => paths.includes(b.path))
      .sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0))[0]?.path;
  };
  const failed = (e: unknown) => toast(String((e as Error).message ?? e), "error");
  /** Runs what ends with a build open, then shows it. */
  const then = (work: Promise<unknown>) =>
    void work.then(props.onOpened).catch((e) => {
      failed(e);
      props.onListed();
    });
  const menu = (o: Owned): Item[] => {
    const path = made(o);
    const open = build.open() ? build.sidebar()?.summary.name : undefined;
    const shared = o.account.realm === "wegame";
    return [

        path ? { label: ch("update"), onSelect: () => then(updateBuildAt(path, linkTo(o))) } : null,
        { label: ch(path ? "openNew" : "open"), onSelect: () => then(openCharacter(o)) },
        open ? { label: ch("into", { name: open }), onSelect: () => then(importCharacter(o, { mode: "add", name: o.character.name, config: false })) } : null,
        {
          label: ch("copy"),
          onSelect: () =>
            void codeOf(o)
              .then((code) => Clipboard.writeText(code))
              .then(() => toast(ch("copied")))
              .catch(failed),
        },
        { type: "separator" as const },
        { label: ch("refresh"), onSelect: () => void refreshAccount(o.account).catch(failed) },
        {
          label: ch(shared ? "forgetShared" : "forget"),
          onSelect: async () => {
            if (await confirm({ title: ch(shared ? "forgetShared" : "forget"), description: `${accountLabel(o.account)}\n${ch("forgetBody")}`, action: accountStrings(language()).remove, destructive: true })) forgetAccount(o.account);
          },
        },
      ];
  };
  return (
    <>
      <If
        when={shown().length}
        else={
          <Empty
            class="flex-1"
            icon="users"
            title={ch(props.query.trim() ? "none" : "empty")}
            description={props.query.trim() ? "" : ch("emptyHint")}
            action={props.query.trim() ? undefined : <Button label={ch("add")} variant="primary" onPress={() => adding.set(true)} testID="characters-add-first" />}
          />
        }
      >
        <Scroll class="flex-1" scrollbar>
          <Each of={shown()} key={keyOf}>
            {(o) => {
              const path = () => made(o());
              return <CharacterRow owned={o()} made={path()} onOpen={() => then(openCharacter(o()))} onUpdate={() => then(updateBuildAt(path()!, linkTo(o())))} menu={() => menu(o())} />;
            }}
          </Each>
        </Scroll>
      </If>
      <AddCharacters open={adding()} game={props.game} onClose={() => adding.set(false)} />
    </>
  );
}
