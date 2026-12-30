// The page's side of the words crate: the app's dictionary (lib.rs) in a page, by the names the app's module has.
const text = new TextEncoder();
const string = new TextDecoder();

export class Words {
  constructor(module) {
    this.x = new WebAssembly.Instance(module, {}).exports;
  }
  #room(data) {
    const p = this.x.room(data.length);
    new Uint8Array(this.x.memory.buffer, p, data.length).set(data);
    return [p, data.length];
  }
  /** A CSV file of `trs`, by its path there ("zh-rCN/GUI.csv"). */
  give(path, data) {
    const at = [text.encode(path), data].map((d) => this.#room(d));
    this.x.give(...at.flat());
  }
  ask(op, ...args) {
    const at = [op, JSON.stringify(args)].map((s) => this.#room(text.encode(s)));
    const n = this.x.ask(...at.flat());
    return string.decode(new Uint8Array(this.x.memory.buffer, this.x.answer(), n));
  }
}
