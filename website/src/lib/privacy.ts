// The privacy page's copy (English only): what POBT's usage statistics (NsMetry, src/analytics.ts)
// send. Keep it in step with the app: the events are the `nsmetry.track` calls and the screens `useScreenTracking`
// in src/Launcher.tsx. Its strings are the site's own and may hold links (rendered with set:html).

export const NSMETRY = "https://github.com/huacnlee/nsmetry";
export const ENDPOINT = "nsmetry.huacnlee-account.workers.dev";

export interface PrivacySection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
  after?: string[];
}

export interface PrivacyCopy {
  title: string;
  description: string;
  back: string;
  updated: string;
  intro: string[];
  sections: PrivacySection[];
}

const UPDATED = "2026-12-22";
const code = (s: string) => `<code>${s}</code>`;

export const privacy: PrivacyCopy = {
  title: "Privacy · POBT",
  description: "What POBT's anonymous usage statistics send, and what they never send.",
  back: "Back to POBT",
  updated: `Last updated ${UPDATED}`,
  intro: [
    "POBT runs on your computer: your builds, characters and settings stay there. To learn which parts of POBT are used and what to work on next, it sends anonymous usage statistics through <a href=\"" +
      NSMETRY +
      "\" rel=\"noopener\">NsMetry</a>, an open-source analytics service we run ourselves. This page says what it sends and what it never sends.",
  ],
  sections: [
    {
      heading: "What is sent",
      items: [
        `<strong>The screens you open</strong>, as a short path such as ${code("/launcher")}, ${code("/editor/items")}, ${code("/classic")} or ${code("/pro")}: never a build's name or a file's path.`,
        "<strong>A few actions, counted</strong>: importing, opening, creating and saving a build; copying a build code; browsing poe.ninja's builds (and whether a filter was set) and opening one; starting the classic POB. Each carries only the game, PoE1 or PoE2.",
        "<strong>With each of them</strong>: the POBT version, the operating system and its version (such as “Windows NT 10.0”), the window's width (kept only as a size class) and the time.",
        "<strong>An anonymous install id</strong>: a random number POBT makes the first time it runs and keeps with its settings. It counts how many people use POBT and whether they come back. It is not tied to your name, game account or computer, and the server stores only a hash of it.",
      ],
    },
    {
      heading: "What is never sent",
      items: [
        "Your builds: their codes, passives, items or skills.",
        "Character, account, league or build names.",
        "File and folder paths.",
        "Market searches, items you price-check, prices.",
        "Your email or POBT Pro account.",
        "What you type, or pictures of your screen.",
      ],
    },
    {
      heading: "Where it goes",
      paragraphs: [
        `POBT collects the events and sends them together, at most once every few minutes, to our own NsMetry server at ${code(ENDPOINT)}, on Cloudflare. Nothing goes to an advertising or third-party analytics company, and no cookies are used.`,
        "The server does not store your IP address (at most, the country is read from the connection). The events themselves are deleted within 48 hours; only daily counts are kept.",
        "Development builds and automated tests send nothing.",
      ],
    },
    {
      heading: "Turning it off",
      paragraphs: [
        `POBT has no setting for it yet. If you would rather send nothing, block ${code(ENDPOINT)} in your firewall or hosts file: POBT works exactly the same without it.`,
      ],
    },
    {
      heading: "Questions",
      paragraphs: [
        "Ask in <a href=\"https://github.com/huacnlee/pobt/issues\" rel=\"noopener\">POBT's GitHub issues</a>. The code that sends the statistics is open: <a href=\"https://github.com/huacnlee/pobt/blob/main/src/analytics.ts\" rel=\"noopener\">src/analytics.ts</a> in POBT, and <a href=\"" +
          NSMETRY +
          "\" rel=\"noopener\">NsMetry</a> itself.",
      ],
    },
  ],
};
