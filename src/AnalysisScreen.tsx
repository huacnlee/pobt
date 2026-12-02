// The launcher's AI build analysis (Tools menu): a build of POB's, a file or a build code analysed by Claude Code or
// Codex on the user's machine (`Pob.aiStart`, ext/pobt-native/src/ai.rs), and its report (AnalysisView.tsx).
import { Clipboard, type JSX, Scroll, Shader, signal, Text, View } from "nsh";
import { Pob } from "pobt/native";
import { AGENT_SITES, aiErrorText, analysisStrings, reportText, whenText, type Agent, type AiProgress, type BuildRoot } from "./analysis";
import { AnalysisFailed, AnalysisReport, AnalysisRunning, PANEL, SmallButton, watchAnalysis } from "./AnalysisView";
import { GATE } from "./gate";
import { BODY, BrassButton as Button, C, DISPLAY, Field, GoldRule as Rule, say, Segmented, TreeRow, treeRows } from "./ui/launcher";

/** A build analysed by an AI already on the user's computer, Claude Code or Codex: the agent, the build (one of
 * POB's, a file, or a build code) and a question of the user's; then the report, overall and by dimension (damage,
 * defence, recovery, ailments, utility, gear). The analysis goes on if the page is left, and shows on coming back. */
export function AnalysisScreen(props: { language: string | null; titleBar: (backLabel: string) => JSX.Element }) {
  const s = () => analysisStrings(props.language);
  const agents = signal<Agent[]>(JSON.parse(Pob.aiAgents() || "[]"));
  const agent = signal<string>(agents()[0]?.id ?? "");
  const roots = signal<BuildRoot[]>(JSON.parse(Pob.aiBuilds() || "[]"));
  const source = signal<"builds" | "code">("builds");
  const opened = signal<string[]>(roots().length === 1 ? [roots()[0].root] : []);
  // The build chosen: its file's whole path.
  const build = signal<string | null>(null);
  // Choosing a build shows the report kept beside it, if one (unless an analysis runs).
  const choose = (path: string) => {
    build.set(path);
    if (running()) return;
    const kept = Pob.aiSaved(path);
    job.set(kept ? JSON.parse(kept) : null);
  };
  const code = signal("");
  const question = signal("");
  const job = signal<AiProgress | null>(null);
  const seconds = signal(0);
  const running = () => job()?.state === "running";

  const lookAgain = () => {
    agents.set(JSON.parse(Pob.aiAgents() || "[]"));
    if (!agents().some((a) => a.id === agent())) agent.set(agents()[0]?.id ?? "");
    roots.set(JSON.parse(Pob.aiBuilds() || "[]"));
  };
  const toggle = (path: string) => opened.set(opened().includes(path) ? opened().filter((x) => x !== path) : [...opened(), path]);
  const pick = async () => {
    const file = await Pob.pickBuild();
    if (file) {
      source.set("builds");
      choose(file);
    }
  };

  // Watches the analysis until it ends, counting the seconds it takes.
  const watch = () =>
    watchAnalysis((p, secs) => {
      job.set(p);
      seconds.set(secs);
      if (p?.state === "failed") say(aiErrorText(s(), p.error), true);
    });
  // One running or done before: shown, and watched on.
  const last = Pob.aiProgress();
  if (last) {
    job.set(JSON.parse(last));
    if (running()) watch();
  }

  const analyse = () => {
    if (running() || !agent()) return;
    // A build's file keeps its report beside it (`<name>.ai.json`), for the editor too
    const from = source() === "code" ? { code: code().trim() } : { path: build() ?? "", save_to: build() ?? "" };
    if (!("code" in from ? from.code : from.path)) return;
    const sent = Pob.aiStart(JSON.stringify({ agent: agent(), ...from, language: s().answerIn, question: question().trim() }));
    if (sent) watch();
  };

  const report = () => (job()?.state === "done" ? job()!.report : null);
  const copy = async () => {
    const r = report();
    await Clipboard.writeText(r ? reportText(s(), r) : job()?.raw ?? "");
    say(s().copied);
  };
  const agentName = (id: string) => agents().find((a) => a.id === id)?.name ?? id;
  const fileName = (path: string) => path.split(/[\\/]/).pop()!.replace(/\.xml$/i, "");

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Shader source={GATE} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)" }} />
      {props.titleBar(s().back)}

      <View style={{ flex: 1, flexDirection: "row", gap: 20, paddingHorizontal: 32, paddingTop: 12, paddingBottom: 24 }}>
        {/* What to analyse, and with which AI */}
        <View style={{ ...PANEL, width: 360 }}>
          <Text style={{ fontFamily: DISPLAY, fontSize: 16, fontWeight: "700", letterSpacing: 3, color: C.goldHi }}>{s().title}</Text>
          <Rule width={320} />
          <If
            when={agents().length > 0}
            else={
              <View style={{ gap: 10 }}>
                <Text style={{ fontFamily: BODY, fontSize: 14, fontWeight: "700", color: C.unique }}>{s().noAgent.title}</Text>
                <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text, lineHeight: 20 }}>{s().noAgent.body}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <SmallButton label={s().noAgent.claude} onPress={() => Pob.openUrl(AGENT_SITES.claude)} />
                  <SmallButton label={s().noAgent.codex} onPress={() => Pob.openUrl(AGENT_SITES.codex)} />
                  <SmallButton label={s().noAgent.refresh} accent onPress={lookAgain} />
                </View>
              </View>
            }
          >
            <View style={{ gap: 5 }}>
              <Text style={{ fontFamily: BODY, fontSize: 12, color: C.gold }}>{s().agent}</Text>
              <Segmented items={agents().map((a) => ({ value: a.id, label: a.name }))} value={agent()} onChange={agent.set} />
            </View>
          </If>
          <Segmented
            items={[
              { value: "builds", label: s().source.builds },
              { value: "code", label: s().source.code },
            ]}
            value={source()}
            onChange={(v) => source.set(v as "builds" | "code")}
          />
          <If
            when={source() === "builds"}
            else={<Field label={s().codeLabel} hint={s().codeHint} placeholder="eNrtvVtz…" value={code} onChange={code.set} onSubmit={analyse} />}
          >
            <View style={{ flex: 1, minHeight: 120, borderWidth: 1, borderColor: C.trim, backgroundColor: "rgba(0,0,0,0.5)" }}>
              <If
                when={roots().length > 0}
                else={
                  <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 12 }}>
                    <Text style={{ fontFamily: BODY, fontSize: 12, color: C.dim, textAlign: "center" }}>{s().noBuilds}</Text>
                  </View>
                }
              >
                <Scroll style={{ flex: 1 }}>
                  <View style={{ paddingVertical: 4 }}>
                    <Each of={roots()}>
                      {(root) => (
                        <View>
                          <TreeRow label={root().root} kind={opened().includes(root().root) ? "open" : "closed"} depth={0} selected={false} onPress={() => toggle(root().root)} />
                          <If when={opened().includes(root().root)}>
                            {/* Folders opened are kept by their whole paths: each root's, from it */}
                            <Each of={treeRows(root().tree, opened().filter((p) => p.startsWith(`${root().root}/`)).map((p) => p.slice(root().root.length + 1)), 1)}>
                              {(row) => {
                                const full = () => `${root().root}/${row().entry.path}`;
                                return (
                                  <TreeRow
                                    label={row().entry.dir ? row().entry.name : row().entry.name.replace(/.xml$/i, "")}
                                    kind={row().entry.dir ? (opened().includes(full()) ? "open" : "closed") : "build"}
                                    depth={row().depth}
                                    selected={!row().entry.dir && build() === full()}
                                    onPress={() => (row().entry.dir ? toggle(full()) : choose(full()))}
                                  />
                                );
                              }}
                            </Each>
                          </If>
                        </View>
                      )}
                    </Each>
                  </View>
                </Scroll>
              </If>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ flex: 1, fontFamily: BODY, fontSize: 12, color: build() ? C.unique : C.dim, numberOfLines: 1 }}>{build() ? fileName(build()!) : ""}</Text>
              <SmallButton label={s().pickFile} onPress={pick} />
            </View>
          </If>
          <Field label={s().question} placeholder={s().questionHint} value={question} onChange={question.set} onSubmit={analyse} />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
            <Button label={s().analyse} onPress={analyse} />
          </View>
        </View>

        {/* The analysis running, how it ended, or its report */}
        <View style={{ flex: 1 }}>
          <If when={running() ? job() : null}>
            {(j) => <AnalysisRunning s={s()} job={j()} seconds={seconds()} agentName={agentName(j().agent)} onStop={() => Pob.aiCancel()} />}
          </If>
          <If when={job()?.state === "failed" || job()?.state === "cancelled" ? job() : null}>{(j) => <AnalysisFailed s={s()} job={j()} />}</If>
          <If when={!job()}>
            <View style={{ ...PANEL, flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: BODY, fontSize: 13, color: C.dim, maxWidth: 420, textAlign: "center", lineHeight: 20 }}>{s().empty}</Text>
            </View>
          </If>
          <If when={job()?.state === "done" ? job() : null}>
            {(j) => <AnalysisReport s={s()} job={j()} meta={s().madeBy(agentName(j().agent), whenText(j().finished))} onCopy={copy} />}
          </If>
        </View>
      </View>
    </View>
  );
}
