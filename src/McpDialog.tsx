// POBT's MCP server (ext/pobt-native/src/mcp.rs), the title bar's MCP: a guide to connecting an AI agent to it, as
// mcp.nsh.dev's — the server's address, then each client's command or configuration (Claude Code and Codex added in one
// press with their own CLI, `Pob.mcpInstall`), a test from a terminal, what the agent can do, and what to know. The
// server listens from the start unless turned off here (`Settings::mcp`).
import { Clipboard, type JSX, Scroll, signal, Text, View } from "nsh";
import { Pob } from "pobt/native";
import { appSettings, saveSettings } from "./app-settings";
import { language } from "./editor/i18n";
import { Button, Icon, Modal, Switch, Tabs, toast } from "./ui";

type Client = "claude" | "codex" | "other" | "desktop" | "curl";

type Strings = {
  title: string;
  subtitle: string;
  body: string;
  server: string;
  serverNote: string;
  listening: string;
  stopped: string;
  failed: string;
  retry: string;
  on: string;
  connect: string;
  clients: Record<Client, { label: string; hint: string }>;
  terminal: string;
  add: string;
  added: string;
  notFound: string;
  json: string;
  desktopSteps: string[];
  curl: string;
  tools: string;
  toolList: string[];
  know: string;
  knowList: string[];
  copy: string;
  copied: string;
  close: string;
};

const STRINGS: Record<string, Strings> = {
  en: {
    title: "MCP",
    subtitle: "POBT's MCP server",
    body: "Let an AI agent on this machine (Claude Code, Codex, Cursor, …) read and change your builds with Path of Building's own calculations, keep your builds folder, and import your characters again.",
    server: "Server URL",
    serverNote: "This machine only. No account, key or sign-in. Streamable HTTP transport.",
    listening: "Running",
    stopped: "Turned off",
    failed: "Not running: {error}",
    retry: "Retry",
    on: "On",
    connect: "Connect",
    clients: {
      claude: { label: "Claude Code", hint: "Terminal command" },
      codex: { label: "Codex", hint: "Terminal command" },
      other: { label: "Other clients", hint: "Cursor, VS Code, … · JSON config" },
      desktop: { label: "Claude Desktop", hint: "Through mcp-remote" },
      curl: { label: "curl", hint: "Test from a terminal" },
    },
    terminal: "Run it in a terminal, or let POBT run it:",
    add: "Add to {client}",
    added: "Added to {client}: start a new session there",
    notFound: "{client} was not found on this machine",
    json: "Add the server to the client's MCP configuration (field names vary by client):",
    desktopSteps: [
      "Claude Desktop starts its servers itself: install Node.js, which brings npx.",
      "Open Settings → Developer → Edit Config, and add this to claude_desktop_config.json:",
      "Restart Claude Desktop.",
    ],
    curl: "POBT answers with its tools:",
    tools: "What the agent can do",
    toolList: [
      "Read the build open in the editor: its digest, POB's stats and Calcs breakdowns, skills, items, tree, configuration, notes.",
      "Change it: gems and socket groups, items (tried first), passive nodes and masteries, configuration, notes.",
      "Optimise with POB: node power, the support gem search, config scenes compared.",
      "Keep builds: open, save, rename, move, delete; import characters again into their builds, keeping notes and configuration.",
    ],
    know: "Good to know",
    knowList: [
      "The agent works on the build open in POBT's build editor; its changes show there at once, and stay unsaved until it (or you) saves.",
      "POBT must be running for the agent to reach it.",
      "Ask for one of its prompts: analyze_build, optimize_build, update_character_builds.",
    ],
    copy: "Copy",
    copied: "Copied",
    close: "Close",
  },
  "zh-rCN": {
    title: "MCP",
    subtitle: "POBT 的 MCP 服务",
    body: "让本机的 AI（Claude Code、Codex、Cursor…）用 Path of Building 自己的计算读取和修改你的 BD、整理构筑文件夹，并重新导入你的角色。",
    server: "服务地址",
    serverNote: "仅限本机。无需账号、密钥或登录。Streamable HTTP 传输。",
    listening: "运行中",
    stopped: "已关闭",
    failed: "未运行：{error}",
    retry: "重试",
    on: "开启",
    connect: "连接",
    clients: {
      claude: { label: "Claude Code", hint: "终端命令" },
      codex: { label: "Codex", hint: "终端命令" },
      other: { label: "其他客户端", hint: "Cursor、VS Code… · JSON 配置" },
      desktop: { label: "Claude Desktop", hint: "通过 mcp-remote" },
      curl: { label: "curl", hint: "在终端测试" },
    },
    terminal: "在终端运行，或让 POBT 代为运行：",
    add: "添加到 {client}",
    added: "已添加到 {client}：在那里开一个新会话即可使用",
    notFound: "本机没有找到 {client}",
    json: "把服务加到客户端的 MCP 配置里（不同客户端字段名可能不同）：",
    desktopSteps: [
      "Claude Desktop 会自己启动服务：先安装 Node.js（自带 npx）。",
      "打开 设置 → 开发者 → 编辑配置，在 claude_desktop_config.json 里加入：",
      "重启 Claude Desktop。",
    ],
    curl: "POBT 会返回它的工具列表：",
    tools: "AI 能做什么",
    toolList: [
      "读取编辑器里打开的构筑：构筑摘要、POB 的各项数值和计算明细、技能、装备、天赋树、配置、笔记。",
      "修改它：宝石和技能组、装备（先试装）、天赋节点和专精、配置、笔记。",
      "用 POB 优化：节点强度、辅助宝石搜索、配置场景对比。",
      "维护构筑：打开、保存、重命名、移动、删除；重新导入角色更新对应构筑，保留笔记和配置。",
    ],
    know: "须知",
    knowList: [
      "AI 操作的是 POBT 构筑编辑器里打开的构筑，改动立刻显示在编辑器里，在它（或你）保存之前不会写入文件。",
      "POBT 需要保持运行，AI 才能连上。",
      "可以直接让它使用提示词：analyze_build、optimize_build、update_character_builds。",
    ],
    copy: "复制",
    copied: "已复制",
    close: "关闭",
  },
  "zh-rTW": {
    title: "MCP",
    subtitle: "POBT 的 MCP 服務",
    body: "讓本機的 AI（Claude Code、Codex、Cursor…）用 Path of Building 自己的計算讀取和修改你的 BD、整理構築資料夾，並重新匯入你的角色。",
    server: "服務位址",
    serverNote: "僅限本機。無需帳號、金鑰或登入。Streamable HTTP 傳輸。",
    listening: "執行中",
    stopped: "已關閉",
    failed: "未執行：{error}",
    retry: "重試",
    on: "開啟",
    connect: "連線",
    clients: {
      claude: { label: "Claude Code", hint: "終端機指令" },
      codex: { label: "Codex", hint: "終端機指令" },
      other: { label: "其他用戶端", hint: "Cursor、VS Code… · JSON 設定" },
      desktop: { label: "Claude Desktop", hint: "透過 mcp-remote" },
      curl: { label: "curl", hint: "在終端機測試" },
    },
    terminal: "在終端機執行，或讓 POBT 代為執行：",
    add: "加入 {client}",
    added: "已加入 {client}：在那裡開新的工作階段即可使用",
    notFound: "本機找不到 {client}",
    json: "把服務加到用戶端的 MCP 設定裡（不同用戶端欄位名稱可能不同）：",
    desktopSteps: [
      "Claude Desktop 會自己啟動服務：先安裝 Node.js（內含 npx）。",
      "開啟 設定 → 開發者 → 編輯設定，在 claude_desktop_config.json 裡加入：",
      "重新啟動 Claude Desktop。",
    ],
    curl: "POBT 會回傳它的工具清單：",
    tools: "AI 能做什麼",
    toolList: [
      "讀取編輯器裡開啟的構築：構築摘要、POB 的各項數值和計算明細、技能、裝備、天賦樹、設定、筆記。",
      "修改它：寶石和技能組、裝備（先試裝）、天賦節點和專精、設定、筆記。",
      "用 POB 最佳化：節點強度、輔助寶石搜尋、設定場景比較。",
      "維護構築：開啟、儲存、重新命名、移動、刪除；重新匯入角色更新對應構築，保留筆記和設定。",
    ],
    know: "須知",
    knowList: [
      "AI 操作的是 POBT 構築編輯器裡開啟的構築，變更立刻顯示在編輯器裡，在它（或你）儲存之前不會寫入檔案。",
      "POBT 需要保持執行，AI 才能連上。",
      "可以直接讓它使用提示詞：analyze_build、optimize_build、update_character_builds。",
    ],
    copy: "複製",
    copied: "已複製",
    close: "關閉",
  },
  "ko-KR": {
    title: "MCP",
    subtitle: "POBT MCP 서버",
    body: "이 컴퓨터의 AI 에이전트(Claude Code, Codex, Cursor…)가 Path of Building의 계산으로 빌드를 읽고 수정하며, 빌드 폴더를 정리하고 캐릭터를 다시 가져옵니다.",
    server: "서버 URL",
    serverNote: "이 컴퓨터 전용. 계정, 키, 로그인 없음. Streamable HTTP 전송.",
    listening: "실행 중",
    stopped: "꺼짐",
    failed: "실행 안 됨: {error}",
    retry: "다시 시도",
    on: "켜기",
    connect: "연결",
    clients: {
      claude: { label: "Claude Code", hint: "터미널 명령" },
      codex: { label: "Codex", hint: "터미널 명령" },
      other: { label: "기타 클라이언트", hint: "Cursor, VS Code… · JSON 설정" },
      desktop: { label: "Claude Desktop", hint: "mcp-remote 사용" },
      curl: { label: "curl", hint: "터미널에서 테스트" },
    },
    terminal: "터미널에서 실행하거나 POBT가 실행하게 하세요:",
    add: "{client}에 추가",
    added: "{client}에 추가됨: 새 세션을 시작하세요",
    notFound: "이 컴퓨터에서 {client}을(를) 찾을 수 없습니다",
    json: "클라이언트의 MCP 설정에 서버를 추가하세요 (필드 이름은 클라이언트마다 다를 수 있음):",
    desktopSteps: [
      "Claude Desktop은 서버를 직접 실행합니다: npx가 포함된 Node.js를 설치하세요.",
      "설정 → 개발자 → 설정 편집을 열고 claude_desktop_config.json에 추가:",
      "Claude Desktop을 다시 시작하세요.",
    ],
    curl: "POBT가 도구 목록으로 응답합니다:",
    tools: "에이전트가 할 수 있는 일",
    toolList: [
      "편집기에 열린 빌드 읽기: 요약, POB 수치와 계산 내역, 스킬, 아이템, 패시브 트리, 설정, 메모.",
      "수정: 젬과 소켓 그룹, 아이템(먼저 시험), 패시브와 마스터리, 설정, 메모.",
      "POB로 최적화: 노드 파워, 보조 젬 검색, 설정 장면 비교.",
      "빌드 관리: 열기, 저장, 이름 변경, 이동, 삭제; 캐릭터를 다시 가져와 빌드 갱신(메모와 설정 유지).",
    ],
    know: "알아둘 점",
    knowList: [
      "에이전트는 POBT 빌드 편집기에 열린 빌드를 다루며, 변경은 즉시 표시되고 저장하기 전까지 파일에 쓰이지 않습니다.",
      "에이전트가 연결하려면 POBT가 실행 중이어야 합니다.",
      "프롬프트를 사용해 보세요: analyze_build, optimize_build, update_character_builds.",
    ],
    copy: "복사",
    copied: "복사됨",
    close: "닫기",
  },
};

const strings = () => STRINGS[language() ?? "en"] ?? STRINGS.en!;

type Info = { listening: boolean; url: string; error: string; client: string | null; lastSeen: number | null };

const shown = signal(false);
const info = signal<Info>({ listening: false, url: "", error: "", client: null, lastSeen: null });
/** The agents on this machine POBT can add itself to. */
const found = signal<{ claude: boolean; codex: boolean }>({ claude: false, codex: false });
const refresh = () => info.set(JSON.parse(Pob.mcpInfo()));

/** Opens the MCP guide, with the server's state and the agents found now. */
export function openMcp() {
  refresh();
  found.set(JSON.parse(Pob.mcpClients()));
  shown.set(true);
}

/** The server listens from the start unless it was turned off here. */
export function startMcp() {
  if (appSettings().mcp === false) return;
  const why = Pob.mcpStart();
  if (why) console.warn(`MCP: ${why}`);
}

function commands(url: string): Record<Client, string> {
  const json = (server: object) => JSON.stringify({ mcpServers: { pobt: server } }, null, 2);
  return {
    claude: `claude mcp add --transport http --scope user pobt ${url}`,
    codex: `codex mcp add pobt --url ${url}`,
    other: json({ type: "http", url }),
    desktop: json({ command: "npx", args: ["-y", "mcp-remote", url] }),
    curl: `curl -s ${url} -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
  };
}

/** A command or configuration, in a box with its Copy. */
function Code(props: { text: string }) {
  const copy = () => void Clipboard.writeText(props.text).then(() => toast(strings().copied));
  return (
    <View class="flex-row items-center gap-2 rounded-(--radius) border border-border bg-muted py-1 pl-2.5 pr-1">
      <Text class="flex-1 font-mono text-xs text-foreground">
        {props.text}
      </Text>
      <Button variant="ghost" size="sm" icon="copy" accessibilityLabel={strings().copy} tooltip={strings().copy} onPress={copy} />
    </View>
  );
}

function Section(props: { title: string; children: JSX.Element }) {
  return (
    <View class="gap-1.5">
      <Text class="text-xs font-medium uppercase tracking-wide text-muted-foreground">{props.title}</Text>
      {props.children}
    </View>
  );
}

function Bullets(props: { items: string[] }) {
  return (
    <View class="gap-1">
      <Each of={props.items}>{(item) => <Text class="text-xs text-muted-foreground">{`• ${item()}`}</Text>}</Each>
    </View>
  );
}

export function McpDialogHost() {
  const client = signal<Client>("claude");
  const installing = signal(false);
  const open = (on: boolean) => (on ? openMcp() : shown.set(false));
  const turn = (on: boolean) => {
    saveSettings({ mcp: on ? null : false });
    if (on) {
      const why = Pob.mcpStart();
      if (why) toast(strings().failed.replace("{error}", why), "error");
    } else {
      Pob.mcpStop();
    }
    refresh();
  };
  const install = async (which: "claude" | "codex") => {
    const name = strings().clients[which].label;
    installing.set(true);
    const why = await Pob.mcpInstall(which);
    installing.set(false);
    if (why) toast(why, "error");
    else toast(strings().added.replace("{client}", name));
  };
  const status = () => {
    const i = info();
    if (i.listening) return { text: strings().listening, tone: "primary" as const, icon: "circle-check" as const };
    if (appSettings().mcp === false) return { text: strings().stopped, tone: "muted" as const, icon: "minus" as const };
    return { text: strings().failed.replace("{error}", i.error), tone: "warning" as const, icon: "triangle-alert" as const };
  };
  const tabs = () => (Object.keys(strings().clients) as Client[]).map((value) => ({ value, label: strings().clients[value].label, testID: `mcp-${value}` }));
  const cmd = () => commands(info().url);
  return (
    <Modal
      open={shown()}
      onOpenChange={open}
      class="w-[680px]"
      title={`${strings().title} · ${strings().subtitle}`}
      description={strings().body}
      footer={<Button variant="primary" label={strings().close} onPress={() => open(false)} />}
    >
      {/* out to the dialog's edge (past its padding), so the scrollbar sits on the border; the content keeps the padding */}
      <Scroll class="max-h-[440px] shrink" style={{ marginRight: -16 }} contentClass="gap-4 pr-4" scrollbar>
        <Section title={strings().server}>
          <View class="flex-row items-center gap-3">
            <View class="flex-1">
              <Code text={info().url} />
            </View>
            <Switch checked={appSettings().mcp !== false} onChange={turn} label={strings().on} />
          </View>
          <View class="flex-row items-center gap-1.5">
            <Icon name={status().icon} size="sm" tone={status().tone} />
            <Text class="text-xs text-muted-foreground">{`${status().text} · ${strings().serverNote}`}</Text>
            <If when={appSettings().mcp !== false && !info().listening}>
              <Button variant="ghost" size="sm" icon="refresh-cw" label={strings().retry} onPress={() => turn(true)} />
            </If>
          </View>
        </Section>
        <Section title={strings().connect}>
          <Tabs items={tabs()} value={client()} onChange={client.set} label={strings().connect} />
          <Text class="text-xs text-muted-foreground">{strings().clients[client()].hint}</Text>
          <If when={client() === "claude" || client() === "codex"}>
            <Text class="text-sm text-foreground">{strings().terminal}</Text>
            <Code text={cmd()[client()]} />
            <View class="flex-row">
              <Button
                variant="outline"
                icon="plug"
                label={strings().add.replace("{client}", strings().clients[client()].label)}
                busy={installing()}
                disabled={!found()[client() as "claude" | "codex"]}
                tooltip={found()[client() as "claude" | "codex"] ? undefined : strings().notFound.replace("{client}", strings().clients[client()].label)}
                onPress={() => void install(client() as "claude" | "codex")}
                testID="mcp-install"
              />
            </View>
          </If>
          <If when={client() === "other"}>
            <Text class="text-sm text-foreground">{strings().json}</Text>
            <Code text={cmd().other} />
          </If>
          <If when={client() === "desktop"}>
            <Text class="text-sm text-foreground">{`1. ${strings().desktopSteps[0]}`}</Text>
            <Text class="text-sm text-foreground">{`2. ${strings().desktopSteps[1]}`}</Text>
            <Code text={cmd().desktop} />
            <Text class="text-sm text-foreground">{`3. ${strings().desktopSteps[2]}`}</Text>
          </If>
          <If when={client() === "curl"}>
            <Text class="text-sm text-foreground">{strings().curl}</Text>
            <Code text={cmd().curl} />
          </If>
        </Section>
        <Section title={strings().tools}>
          <Bullets items={strings().toolList} />
        </Section>
        <Section title={strings().know}>
          <Bullets items={strings().knowList} />
        </Section>
      </Scroll>
    </Modal>
  );
}
