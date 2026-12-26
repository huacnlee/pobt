// A price as the game's players read one: its amount, then the picture of the currency it is in (a chaos, a divine, an
// exalted orb), wherever a price stands on its own: the market's lists and numbers, the price check's listings. A
// price inside a sentence is still words (`price` of format.ts). The pictures are the game's (ItemArt: downloaded once,
// kept on disk); while one is missing its currency is said in a word, so that a price never loses its unit.
import { Image, resource, signal, Text, View } from "nsh";
import { artSource } from "../data/art";
import { itemName } from "../data/i18n";
import { CURRENCIES } from "../core/currencies";
import { inUnit, type PriceUnit, priceIn, trim } from "./format";

/** What a currency without its picture is called beside a number. */
const SHORT: Record<string, string> = { chaos: "c", divine: "div", exalted: "ex" };

/** The name of a currency (a trade site's id: "divine") in the player's words. */
export const currencyLabel = (id: string) => (CURRENCIES[id] ? itemName(CURRENCIES[id].name) : id);

/** The picture of a currency by its trade id, `size` points, its name read out; its short name while there is none. */
export function CurrencyIcon(props: { id: string; size?: number }) {
  const side = () => props.size ?? 18;
  const failed = signal(false);
  const src = resource(
    () => CURRENCIES[props.id]?.art,
    (art) => {
      failed.set(false);
      return artSource(art);
    },
  );
  return (
    <If when={src() && !failed()} else={<Text class="text-xs text-muted-foreground">{SHORT[props.id] ?? currencyLabel(props.id)}</Text>}>
      <Image src={src()!} style={{ width: side(), height: side(), objectFit: "contain" }} accessibilityLabel={currencyLabel(props.id)} onError={() => failed.set(true)} />
    </If>
  );
}

/** An amount of a currency, the number then its picture. */
export function Amount(props: { amount: string; currency: string; class?: string; size?: number }) {
  return (
    <View class="shrink-0 flex-row items-center gap-1">
      <Text class={`tabular-nums ${props.class ?? "text-sm text-foreground"}`}>{props.amount}</Text>
      <CurrencyIcon id={props.currency} size={props.size} />
    </View>
  );
}

/** A key number's price (`Stat`), in its class. */
export const statPrice = (chaos: number, divine?: number, signed?: boolean) => (cls: string) => <Price chaos={chaos} divine={divine} signed={signed} class={cls} size={22} />;

/** A price of the market shown (`chaos`: in its base unit): in divines once it is worth one, or in `unit`. `prefix`
 * goes before the number ("~", "≥"); `signed`: a profit or a loss, in the base unit; `swap`: one worth less than one of
 * its unit is said as how many of it one buys ("2.7 ↔ 1"), as the exchange trades it. */
export function Price(props: { chaos: number; divine?: number; unit?: PriceUnit; prefix?: string; signed?: boolean; swap?: boolean; class?: string; size?: number }) {
  const said = () => (props.signed ? { amount: Math.abs(props.chaos), currency: inUnit("base") } : priceIn(props.chaos, props.divine, props.unit));
  const text = () => {
    const { amount } = said();
    const sign = props.signed ? (props.chaos > 0 ? "+" : props.chaos < 0 ? "−" : "") : "";
    const number = props.swap && amount > 0 && amount < 1 ? `${trim(1 / amount)} ↔ 1` : trim(amount);
    return `${props.prefix ?? ""}${sign}${number}`;
  };
  return <Amount amount={text()} currency={said().currency} class={props.class} size={props.size} />;
}
