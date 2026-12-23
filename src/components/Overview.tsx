import { useEffect, useMemo, useRef, useState } from "react"
import { Check, ChevronDown, X } from "lucide-react"

import type { Node } from "@/lib/api"
import { convert, monthlyCost } from "@/lib/cost"
import { bytes, money, rate } from "@/lib/format"
import { FX_SOURCE, useRates } from "@/lib/fx"
import {
  DEFAULT_FILTER, isDefault, SORTS, STATUSES, summarize, type ListFilter, type Summary,
} from "@/lib/overview"
import { plural, t as tr } from "@/lib/i18n"

/**
 * 首页卡片上方的两块（1.12.0）：
 *   ① 总览条：在线台数、实时总网速、本月总流量、每月成本（1.15.0 起替掉「即将到期」，到期台数挪到状态筛选上）；
 *   ② 筛选栏：左边地区（国旗 + 台数，点一下只看这个地区，再点取消），右边状态、排序。搜索与分组在页头（见 App）。
 * 筛选只是「看哪几张卡」，不改卡片本身；状态由 App 持有并同步进地址栏（见 @/lib/overview）。
 */
export function Overview({ nodes, filter, onChange, onResort, shown, tiles }: {
  nodes: Node[]
  filter: ListFilter
  onChange: (next: ListFilter) => void
  /** 点当前已选的排序项时刷新一次排序快照。 */
  onResort?: () => void
  /** 筛完还剩几台（与 nodes.length 不同时显示「N / 共 M 台」）。 */
  shown: number
  /** 站长的「显示汇总」设置：关掉时不画总览条。 */
  tiles: boolean
}) {
  const s: Summary = useMemo(() => summarize(nodes), [nodes])
  const set = (patch: Partial<ListFilter>) => onChange({ ...filter, ...patch })
  const filtering = !isDefault({ ...filter, sort: "default" })

  return (
    <div className="space-y-3">
      {tiles && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label={tr("在线", "Online")} value={`${s.online} / ${s.total}`} sub={s.online < s.total ? tr(`${s.total - s.online} 台离线`, `${s.total - s.online} offline`) : tr("全部在线", "All online")} />
        <Tile label={tr("实时总网速", "Total speed")} value={`↓ ${rate(s.rx)}`} sub={`↑ ${rate(s.tx)}`} />
        <Tile label={tr("本月总流量", "Traffic this month")} value={bytes(s.month)} sub={tr("所有机器上下行合计", "Up + down, all nodes")} />
        <CostTile nodes={nodes} />
      </div>}

      <div className="portal-box flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-2 py-2 sm:px-3">
      {s.countries.length > 1 && (
        <div className="header-tools flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex-wrap" role="group" aria-label={tr("按地区筛选", "Filter by region")}>
          {s.countries.map(([cc, count]) => (
            <button
              key={cc}
              type="button"
              aria-pressed={filter.cc === cc}
              onClick={() => set({ cc: filter.cc === cc ? "" : cc })}
              title={cc}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs tabular-nums transition-colors ${
                filter.cc === cc
                  ? "border-primary bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:border-hover hover:text-foreground"
              }`}
            >
              <img src={`/flags/${cc}.svg`} alt="" width={16} height={12} loading="lazy"
                className="h-3 w-4 rounded-[2px] object-cover ring-1 ring-border/70" />
              {cc} {count}
            </button>
          ))}
        </div>
      )}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <div className="flex gap-1" role="group" aria-label={tr("按状态筛选", "Filter by status")}>
          {STATUSES.map((st) => (
            <button
              key={st.key}
              type="button"
              aria-pressed={filter.st === st.key}
              onClick={() => set({ st: st.key })}
              className={`h-7 rounded-md border px-2 text-xs transition-colors sm:px-2.5 ${
                filter.st === st.key ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:border-hover hover:text-foreground"
              }`}
            >
              {st.label()}
              {/* 「即将到期」那颗带上台数（1.15.0：总览条那格换成了每月成本，到期数挪到这里）。 */}
              {st.key === "expiring" && s.expiring > 0 && (
                <span className={`ml-1 tabular-nums ${filter.st === st.key ? "" : "text-warn-ink"}`}>{s.expiring}</span>
              )}
            </button>
          ))}
        </div>
        <SortMenu value={filter.sort} onChange={(sort) => set({ sort })} onResort={onResort} />
        </div>
      </div>

      {filtering && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{tr(`显示 ${shown} / 共 ${s.total} 台`, `Showing ${shown} of ${s.total}`)}</span>
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_FILTER, sort: filter.sort })}
            className="inline-flex items-center gap-0.5 underline-offset-2 hover:text-foreground hover:underline"
          >
            <X className="size-3" aria-hidden />{tr("清除筛选", "Clear filters")}
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * 每月成本（1.15.0，替掉原来的「即将到期」那格）：付费机器按周期折到每月、按币种加总，
 * 再按实时汇率折成人民币（@/lib/cost、@/lib/fx）。汇率取不到时分币种显示「¥x + $y」。
 * 悬停看分币种明细与汇率；ExchangeRate-API 的条款要求注明来源，所以下面那行小字带个链接。
 */
function CostTile({ nodes }: { nodes: Node[] }) {
  const cost = useMemo(() => monthlyCost(nodes), [nodes])
  const base = "CNY"
  const rates = useRates(base, cost.byCurrency.size > 0)
  const total = rates ? convert(cost.byCurrency, rates.rates, base) : null
  const parts = [...cost.byCurrency].sort((a, b) => b[1] - a[1]).map(([cur, amt]) => money(amt, cur))
  const per = tr("/月", "/mo")
  const value = cost.paid === 0 ? "—" : total !== null ? `¥${amount(total)}${per}` : parts.join(" + ")
  const rateNote = rates
    ? [...cost.byCurrency.keys()].filter((c) => c && c !== base && rates.rates[c]).map((c) => `1 ${c} ≈ ${(1 / rates.rates[c]).toFixed(2)} ${base}`).join(" · ")
    : ""
  const title = [parts.join(" + ") + per, rateNote, cost.skipped ? tr(`另有 ${cost.skipped} 台一次性付款未计入`, `${cost.skipped} one-time payment(s) not included`) : ""]
    .filter(Boolean).join("\n")
  const count = tr(`${cost.paid} 台付费`, plural(cost.paid, "paid node"))
  return (
    <Tile
      label={tr("每月成本", "Monthly cost")}
      value={value}
      title={cost.paid ? title : undefined}
      sub={total !== null ? (
        <>
          {count} · <a href={FX_SOURCE} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">{tr("实时汇率", "live FX")}</a>
        </>
      ) : cost.byCurrency.size > 1 ? `${count} · ${tr("未换算", "not converted")}` : count}
    />
  )
}

/** 金额：百元以上取整、带千分位；以下留两位。 */
const amount = (n: number) => (n >= 100 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2))

function SortMenu({ value, onChange, onResort }: {
  value: ListFilter["sort"]
  onChange: (next: ListFilter["sort"]) => void
  onResort?: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && (!(e.target instanceof globalThis.Node) || !ref.current.contains(e.target))) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  const label = (SORTS.find((o) => o.key === value) ?? SORTS[0]).label()
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={tr("排序", "Sort")}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-7 items-center gap-1.5 rounded-md border bg-card px-2 text-xs text-foreground sm:px-2.5 outline-none transition-colors hover:border-hover focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <span>{label}</span>
        <ChevronDown className={`size-3.5 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={tr("排序", "Sort")}
          className="absolute right-0 z-20 mt-1 min-w-32 rounded-md border bg-popover/95 p-1 shadow-lg backdrop-blur-sm"
        >
          {SORTS.map((o) => {
            const active = value === o.key
            return (
              <button
                key={o.key}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  if (o.key === value) onResort?.()
                  else onChange(o.key)
                  setOpen(false)
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                  active ? "bg-muted/70 font-medium text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                }`}
              >
                <span>{o.label()}</span>
                <Check className={`size-3.5 shrink-0 ${active ? "opacity-100" : "opacity-0"}`} aria-hidden />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Tile({ label, value, sub, title }: {
  label: string
  value: string
  sub: React.ReactNode
  title?: string
}) {
  return (
    <div className="portal-box min-w-0" title={title}>
      {/* 手机上标题不单占一条，四格压矮，让节点早点露出来。 */}
      <div className="portal-bar max-sm:min-h-0 max-sm:border-0 max-sm:bg-none max-sm:pt-1.5 max-sm:pb-0 max-sm:text-xs max-sm:leading-4">{label}</div>
      <div className="px-3 pb-1.5 sm:py-2">
        <div className="tnum truncate text-base font-bold leading-5 sm:leading-6">{value}</div>
        <div className="tnum truncate text-xs text-muted-foreground">{sub}</div>
      </div>
    </div>
  )
}
