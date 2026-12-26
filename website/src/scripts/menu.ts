// The menus of links (components/Menu.astro), which the browser opens and closes itself.
export function startMenus() {
  for (const menu of document.querySelectorAll<HTMLDetailsElement>("details.menu")) {
    const button = menu.querySelector("summary")!;
    const links = [...menu.querySelectorAll("a")];
    const close = () => (menu.open = false);
    menu.addEventListener("toggle", () => {
      if (menu.open) menu.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
    });
    menu.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menu.open) {
        close();
        button.focus();
      }
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      menu.open = true;
      const at = links.indexOf(document.activeElement as HTMLAnchorElement);
      links[(at < 0 && step < 0 ? links.length - 1 : at + step + links.length) % links.length]!.focus();
    });
    menu.addEventListener("focusout", (e) => {
      if (e.relatedTarget && !menu.contains(e.relatedTarget as Node)) close();
    });
    document.addEventListener("pointerdown", (e) => {
      if (!menu.contains(e.target as Node)) close();
    });
  }
}
