import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Clock, Package, Radiation, X } from "lucide-react";
import { isAtWar, type GameState } from "@/game/state";
import { GOODS, directTrade, ensureGoods, marketOrder, type Good } from "@/game/goods";
import { buyEquipment, ensureEquipment, reserveOf, sellEquipment, useEquipment } from "@/game/equipmentMarket";
import { MARKET_ITEMS, itemName, itemUse } from "@/game/marketCatalog";
import { countryFlag } from "@/game/flags";
import type { Action } from "@/multiplayer/rules";
import { CountryFlag } from "./CountryFlag";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { ChoiceSelect } from "./ui/choice-select";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const labels: Record<Good, string> = { arms: "Arms", fuel: "Campaign supplies", steel: "Construction supplies" };

export function MarketModal({ game, me, onClose, onResult, onOrder, onAimVoid }: { game: GameState; me: number; onClose: () => void; onResult: (text: string) => void; onOrder?: (order: Action) => string; onAimVoid: () => void }) {
  const [, refresh] = useState(0);
  const [tab, setTab] = useState("offers");
  const [category, setCategory] = useState("All");
  const [amount, setAmount] = useState(1);
  const [partner, setPartner] = useState(-1);
  const [saleItem, setSaleItem] = useState("equipment-0");
  const [price, setPrice] = useState(100);
  const [result, setResult] = useState("");
  useEffect(() => { const timer = window.setInterval(() => refresh(n => n + 1), 500); return () => window.clearInterval(timer); }, []);
  const g = ensureGoods(game), m = ensureEquipment(game), player = game.empires[me];
  if (!player) return null;
  const partners = game.empires.filter(e => e.alive && e.id !== me && !isAtWar(game, me, e.id));
  const run = (a: Action) => {
    const text = onOrder ? onOrder(a)
      : a.type === "equipmentBuy" ? buyEquipment(game, me, a.offer ?? "", a.payment ?? "cash")
      : a.type === "equipmentUse" ? useEquipment(game, me, a.item ?? "")
      : a.type === "equipmentSell" ? sellEquipment(game, me, a.target ?? -1, a.item ?? "", a.amount ?? 1, a.price ?? 0)
      : a.type === "goodsTrade" ? directTrade(game, me, a.target ?? -1, a.good ?? "arms", a.amount ?? 1, a.price ?? 0)
      : marketOrder(game, me, a.good ?? "arms", a.amount ?? 1, a.side ?? "buy");
    setResult(text); onResult(text); refresh(n => n + 1);
  };
  const offers = m.offers.filter(o => o.seller !== me && (category === "All" || MARKET_ITEMS.find(i => i.id === o.item)?.category === category || o.item === "void-nuke"));
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="game-root max-h-[90dvh] w-[calc(100%_-_1rem)] max-w-2xl overflow-y-auto rounded-lg bg-card p-4 sm:p-5">
      <DialogHeader className="text-left">
        <DialogTitle>Global market</DialogTitle>
        <DialogDescription>{player.name} · Equipment exchange</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-3">
        <div><span className="text-xs text-muted-foreground">Treasury</span><div className="text-xl font-semibold tabular-nums" aria-label="Market treasury">{money(game.treasury.coins[me] ?? 0)}</div></div>
        <div className="text-right text-xs text-muted-foreground"><div className="flex items-center justify-end gap-1"><Clock className="size-3" />Next rotation: {Math.max(0, m.nextTick - game.tick)} days</div><div>{reserveOf(game, me, "bullion")} bullion · {reserveOf(game, me, "bonds")} bonds</div></div>
      </div>
      <div role="tablist" aria-label="Market views" className="flex gap-1 border-b border-border pb-2">
        {[['offers', 'Offers'], ['inventory', 'Stockpiles'], ['sell', 'Sell'], ['supplies', 'Supplies']].map(([value, label]) => <Button key={value} role="tab" aria-selected={tab === value} variant={tab === value ? "default" : "ghost"} size="sm" onClick={() => setTab(value ?? "offers")}>{label}</Button>)}
      </div>
      {result && <p role="status" className="break-words text-sm text-primary">{result}</p>}
      {tab === "offers" && <>
        <ChoiceSelect label="Category" value={category} onChange={setCategory} options={['All', ...new Set(MARKET_ITEMS.map(i => i.category))].map(c => ({ value: c, label: c }))} />
        <div className="grid gap-2 sm:grid-cols-2">
          {offers.map(o => {
            const item = MARKET_ITEMS.find(i => i.id === o.item), seller = game.empires[o.seller], cosmic = o.item === "void-nuke";
            if (!item && !cosmic) return null;
            const enemy = seller ? isAtWar(game, me, seller.id) : false;
            const unavailable = o.remaining < 1 || (seller ? !seller.alive : !cosmic) || game.tick >= m.nextTick;
            return <article key={o.id} className={`flex min-w-0 flex-col gap-2 rounded-md border p-3 ${cosmic ? "border-destructive bg-destructive/10" : "border-border"}`}>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">{seller && <CountryFlag flag={countryFlag(game, seller)} empire={seller} />}{cosmic ? "??? · Rare artifact" : seller?.name}</div>
              <h3 className="break-words text-sm font-semibold">{cosmic ? "Void Nuke" : item && itemName(item, seller?.name ?? "", game.sc.startDate)}</h3>
              <p className="text-xs text-muted-foreground">{cosmic ? "One strike. Permanent void; destroys armies and structures. Cannot be intercepted." : item && itemUse(item)}</p>
              <div className="mt-auto flex items-center justify-between text-xs"><span>{o.remaining} lots remaining</span><strong>{money(o.price)}</strong></div>
              <Button size="sm" disabled={enemy || unavailable || (game.treasury.coins[me] ?? 0) < o.price} onClick={() => run({ type: "equipmentBuy", offer: o.id, payment: "cash" })}><ArrowDownToLine />{enemy ? "At war — blocked" : unavailable ? "Sold out" : `Buy ${money(o.price)}`}</Button>
              {cosmic && <div className="grid grid-cols-2 gap-1">{(['bullion', 'bonds'] as const).map(payment => <Button key={payment} size="sm" variant="outline" disabled={unavailable || reserveOf(game, me, payment) < 50} onClick={() => run({ type: "equipmentBuy", offer: o.id, payment })}>50 {payment}</Button>)}</div>}
            </article>;
          })}
        </div>
        {offers.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No offers in this category.</p>}
      </>}
      {tab === "inventory" && <div className="grid gap-2">
        {(m.voidNukes[me] ?? 0) > 0 && <div className="flex items-center justify-between gap-2 border-b border-destructive py-3"><span className="flex items-center gap-2 text-sm font-semibold"><Radiation className="size-4" />Void Nuke ×{m.voidNukes[me]}</span><Button size="sm" variant="destructive" onClick={onAimVoid}>Choose target</Button></div>}
        {MARKET_ITEMS.filter(i => (m.inventory[i.id]?.[me] ?? 0) > 0).map(i => <div key={i.id} className="flex min-w-0 items-center justify-between gap-3 border-b border-border py-2">
          <div className="min-w-0"><div className="break-words text-sm font-medium">{itemName(i, player.name, game.sc.startDate)} ×{m.inventory[i.id]?.[me]}</div><p className="text-xs text-muted-foreground">{itemUse(i)}</p></div>
          <Button className="shrink-0" size="sm" variant="outline" onClick={() => run({ type: "equipmentUse", item: i.id })}><Package />{i.reserve ? "Redeem" : "Use"}</Button>
        </div>)}
      </div>}
      {tab === "sell" && <section className="grid gap-3">
        <ChoiceSelect label="Buyer" value={partner} onChange={setPartner} options={[{ value: -1, label: 'Choose peaceful buyer' }, ...partners.map(e => ({ value: e.id, label: e.name }))]} />
        <ChoiceSelect label="Equipment" value={saleItem} onChange={setSaleItem} options={MARKET_ITEMS.map(i => ({ value: i.id, label: `${itemName(i, player.name, game.sc.startDate)} (${m.inventory[i.id]?.[me] ?? 0})` }))} />
        <label className="grid gap-1 text-xs text-muted-foreground">Lots<input aria-label="Sale amount" type="number" min={1} max={1000000} value={amount} onChange={e => setAmount(Math.max(1, Math.floor(Number(e.target.value))))} className="rounded-md border border-input bg-background px-2 py-2 text-foreground" /></label>
        <label className="grid gap-1 text-xs text-muted-foreground">Price per lot ($)<input aria-label="Sale unit price" type="number" min={0} max={100000000} value={price} onChange={e => setPrice(Math.max(0, Number(e.target.value)))} className="rounded-md border border-input bg-background px-2 py-2 text-foreground" /></label>
        <Button disabled={!partners.some(e => e.id === partner)} onClick={() => run({ type: 'equipmentSell', target: partner, item: saleItem, amount, price })}><ArrowUpFromLine />Sell for {money(amount * price)}</Button>
      </section>}
      {tab === "supplies" && <div className="grid gap-3">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">Order size<input aria-label="Order size" type="number" min={1} max={1000000} value={amount} onChange={e => setAmount(Math.max(1, Math.floor(Number(e.target.value))))} className="w-24 rounded-md border border-input bg-background px-2 py-1 text-foreground" /></label>
        {GOODS.map(item => <section key={item} className="border-b border-border py-2">
          <div className="flex justify-between gap-2 text-sm"><strong>{labels[item]}</strong><span>{Math.floor(g.stock[item][me] ?? 0).toLocaleString('en-US')} in stock</span></div>
          <div className="my-2 text-xs text-muted-foreground">Produced/s {(g.produced[item][me] ?? 0).toFixed(1)} · Used/s {(g.consumed[item][me] ?? 0).toFixed(1)}</div>
          <div className="grid grid-cols-2 gap-2"><Button size="sm" onClick={() => run({ type: 'market', good: item, amount, side: 'buy' })}>Buy {money(amount * g.prices[item] * 1.05)}</Button><Button size="sm" variant="outline" onClick={() => run({ type: 'market', good: item, amount, side: 'sell' })}>Sell {money(amount * g.prices[item] * 0.95)}</Button></div>
        </section>)}
      </div>}
      <Button variant="ghost" size="sm" onClick={onClose}><X />Close market</Button>
    </DialogContent>
  </Dialog>;
}
