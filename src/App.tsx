import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { Activity, ArrowUp, Search } from "lucide-react"

import { NodeCard } from "@/components/NodeCard"
import { Summary } from "@/components/Summary"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { api, groupsOf, useNodes, type Node } from "@/lib/api"
import { loadConfig } from "@/lib/config"

// `history_days` is absent from hubs predating the hourly tier, which kept a
// week for anonymous callers.
type Me = { authed: boolean; github: boolean; site_name: string; public_page: boolean; history_days?: number }

// Split out because recharts is most of this bundle and the list page draws no
// chart. The landing page is 288 kB rather than 678 kB (95 kB gzipped against
// 207 kB), with the rest fetched once the list has painted, or at once on a
// node's own page.
const loadDetail = () => import("@/components/NodeDetail").then((m) => ({ default: m.NodeDetail }))
const NodeDetail = lazy(loadDetail)

// `/node/{id}` is a real page: it survives a reload, can be linked to, and back
// leaves the detail view rather than the site. The hub serves index.html for any
// unknown path, so no server-side route is required.
function useNodeRoute() {
  const read = () => {
    const match = location.pathname.match(/^\/node\/(\d+)/)
    return match ? Number(match[1]) : null
  }
  const [id, setId] = useState(read)
  useEffect(() => {
    const sync = () => setId(read())
    addEventListener("popstate", sync)
    return () => removeEventListener("popstate", sync)
  }, [])
  // Stable, so the cards it is handed to can skip a frame that leaves them as they are.
  const go = useCallback((next: number | null) => {
    const path = next === null ? "/" : `/node/${next}`
    // The site name leads to the list from the list as well, and each repeat
    // would otherwise cost one more press of back.
    if (location.pathname !== path) history.pushState({}, "", path)
    setId(next)
    scrollTo(0, 0)
  }, [])
  return [id, go] as const
}

const DARK_MEDIA = matchMedia("(prefers-color-scheme: dark)")

/**
 * The visitor's own choice, or the system's while there is none. Only the toggle
 * writes the choice down: persisting the system's answer on load would pin it,
 * leaving a visitor who never touched the toggle in whichever mode their system
 * happened to be in that day. The panel at `/admin/` shares this key on one
 * origin, so it has to hold to the same rule -- one app writing on load pins the
 * others.
 *
 * The system's answer is subscribed to rather than copied into state: a flip
 * landing between the first render and the effect that would have attached the
 * listener is otherwise never heard, and the next one is a day away.
 */
function useTheme() {
  // Storage can be switched off for the site, and then even reading it throws.
  const [saved, setSaved] = useState(() => {
    try {
      return localStorage.getItem("theme")
    } catch {
      return null
    }
  })
  const system = useSyncExternalStore(
    (notify) => {
      DARK_MEDIA.addEventListener("change", notify)
      return () => DARK_MEDIA.removeEventListener("change", notify)
    },
    () => DARK_MEDIA.matches,
  )
  const dark = saved ? saved === "dark" : system

  // Switched with every transition held. Cards, buttons and badges fade their
  // colours over 150 ms while everything else changes at once, so a meter bar
  // already in the dark palette would vanish into a card still white.
  useEffect(() => {
    const hold = document.createElement("style")
    hold.textContent = "*,*::before,*::after{transition:none!important}"
    document.head.append(hold)
    document.documentElement.classList.toggle("dark", dark)
    // Resolves the new colours while transitions are off, so removing the
    // hold starts none.
    void document.body.offsetWidth
    hold.remove()
  }, [dark])

  return [
    dark,
    () => {
      const next = dark ? "light" : "dark"
      try {
        localStorage.setItem("theme", next)
      } catch {
        // The choice then lasts until the page is closed.
      }
      setSaved(next)
    },
  ] as const
}

export default function App() {
  const [dark, toggleTheme] = useTheme()
  const [me, setMe] = useState<Me | null>(null)
  const [meError, setMeError] = useState("")
  const [config, setConfig] = useState<Record<string, unknown> | null>(null)
  const { nodes, error, closed } = useNodes()
  const [open, go] = useNodeRoute()
  // The list's group tab, held here so it survives a visit to a node's page.
  const [group, setGroup] = useState<string | null>(null)

  const [query, setQuery] = useState("")

  const loadMe = useCallback(() => {
    return api<Me>("/me")
      .then((next) => { setMe(next); setMeError("") })
      .catch((e: Error) => setMeError(e.message))
  }, [])

  useEffect(() => {
    loadMe()
    // Requested alongside /me, not after it. It never rejects: any failure
    // yields the defaults.
    void loadConfig().then(setConfig)
  }, [loadMe])

  // Warmed rather than left to Suspense, which requests the chunk only once a
  // render reaches the detail view: without it the first node opened shows a
  // skeleton, 2.6s click-to-chart on 4G against 1.4s unsplit, 1.7s warm. On the
  // list, not before it is on screen: from a server that sends the chunk at
  // once, as one serving precompressed files does, all of it would arrive ahead
  // of /api/nodes on a slow link, 0.4s later to the list on 4G. A node's own
  // page needs the chunk to show anything, so it is fetched there at once.
  const listShown = !!me && !!nodes && !!config
  const onNode = open !== null
  useEffect(() => {
    if (listShown || onNode) void loadDetail()
  }, [listShown, onNode])

  // The status page was closed while this tab was open. `me` holds whatever it
  // reported at load, so it is re-queried; the effect below then directs an
  // anonymous visitor to the panel rather than leaving them on a list that
  // stopped updating with only a red line to explain it.
  useEffect(() => {
    if (closed) void loadMe()
  }, [closed, loadMe])

  useEffect(() => {
    if (me && !me.public_page && !me.authed) location.href = "/admin/"
  }, [me])

  const sorted = [...(nodes ?? [])].sort((a, b) => a.sort - b.sort || a.id - b.id)
  const selected = sorted.find((n) => n.id === open)

  const groups = groupsOf(sorted)
  const ungrouped = sorted.filter((n) => !n.group).length
  // A tab that has since emptied or been renamed -- 未分组 included -- falls back
  // to every node rather than to an empty page, and is forgotten, so a later
  // group of the same name does not take the page over.
  const current = group === null || (group === "" ? ungrouped > 0 : groups.includes(group)) ? group : null
  if (current !== group) setGroup(current)
  const tabs = [
    [null, "首页", sorted.length] as const,
    ...groups.map((g) => [g, g, sorted.filter((n) => n.group === g).length] as const),
    ...(groups.length && ungrouped ? [["", "未分组", ungrouped] as const] : []),
  ]
  // A link to a list opens the whole of it, so a search left in the box is dropped.
  const visit = (next: string | null) => {
    setQuery("")
    setGroup(next)
    go(null)
  }

  // `/node/{id}` is a page people bookmark and share, so the tab needs the node's
  // name. The site name rather than a fixed string, since the hub lets an operator
  // rename the site.
  useEffect(() => {
    document.title = [selected?.name, me?.site_name || "Monitor"].filter(Boolean).join(" · ")
  }, [selected?.name, me?.site_name])

  // Only while there is nothing else to show. Once `me` has loaded, a later
  // failure belongs beside the page rather than over it.
  if (!me) return (
    <div className="grid min-h-svh place-items-center p-6 text-sm text-muted-foreground">
      {meError ? <div className="space-y-3 text-center"><p role="alert">加载失败：{meError}</p><Button onClick={loadMe}>重试</Button></div> : "加载中…"}
    </div>
  )

  // The status page is closed and nobody is signed in: redirect to the panel.
  if (!me.public_page && !me.authed) return null

  return (
    <div className="flex min-h-svh flex-col">
      <header>
        <div className="bg-brand text-white">
          <div className="mx-auto flex max-w-[1280px] items-center justify-end gap-3 px-4 py-1.5 text-xs">
            {/* The panel is a separate app built into the hub, not part of this
                theme, so this is a navigation rather than a route. */}
            <a className="hover:underline" href="/admin/">{me.authed ? "进入后台" : "登录"}</a>
            <span aria-hidden>|</span>
            <button className="hover:underline" onClick={toggleTheme}>{dark ? "浅色模式" : "深色模式"}</button>
          </div>
        </div>
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:py-6">
          {/* The site name is the way back to the list. */}
          <button className="flex min-w-0 items-center gap-2.5 text-brand-ink" onClick={() => visit(null)}>
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand text-white">
              <Activity className="size-6" strokeWidth={2.5} />
            </span>
            <span className="truncate text-2xl font-bold sm:text-3xl">{me.site_name || "Monitor"}</span>
          </button>
          {/* Filters the list as it is typed into; from a node's page, it leads
              back to the list to do so. */}
          <form
            role="search"
            className="flex w-full sm:w-96"
            onSubmit={(e) => {
              e.preventDefault()
              go(null)
            }}
          >
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                aria-label="搜索节点"
                placeholder="搜索节点名称、地区、系统…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  if (open !== null && e.target.value.trim()) go(null)
                }}
                // 16px on a phone: iOS zooms the page into a smaller field.
                className="h-8 w-full rounded-l-md border border-r-0 border-muted-foreground/60 bg-card pr-2 pl-7 text-base outline-none focus:border-brand sm:text-[13px]"
              />
            </div>
            <button className="h-8 shrink-0 rounded-r-md bg-linear-to-b from-nav-from to-nav-to px-4 text-[13px] text-white hover:text-[#fc6]">搜索</button>
          </form>
        </div>
      </header>

      {/* Outside the header, whose end would otherwise unstick it. */}
      <div className="sticky top-0 z-10 mx-auto w-full max-w-[1280px] px-4">
        <nav aria-label="分组" className="flex overflow-x-auto rounded-md bg-linear-to-b from-nav-from to-nav-to px-1 py-1 shadow-sm">
          {tabs.map(([value, label, count]) => {
            const active = open === null && current === value
            return (
              <button
                // Group names are free text, so they carry a prefix no key of
                // the 首页 tab can share.
                key={value === null ? "*" : `=${value}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "shrink-0 rounded-md px-4 py-1.5 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-hover",
                  active ? "bg-brand" : "hover:text-[#fc6]",
                )}
                onClick={() => visit(value)}
              >
                {label}
                {nodes && <span className="tnum ml-1.5 text-xs opacity-80">{count}</span>}
              </button>
            )
          })}
        </nav>
      </div>

      <main className="mx-auto w-full max-w-[1280px] space-y-3 px-4 py-3">
        {error && <p className="text-sm text-destructive">{error}</p>}

        {open !== null ? (
          !nodes ? (
            <Skeleton className="h-96" />
          ) : selected ? (
            <Suspense fallback={<Skeleton className="h-96" />}>
              <NodeDetail
                node={selected}
                historyDays={me.history_days ?? 7}
                onHome={() => visit(null)}
                onGroup={visit}
              />
            </Suspense>
          ) : (
            <p className="py-16 text-center text-sm text-muted-foreground">
              节点不存在或未公开。<button className="underline" onClick={() => go(null)}>返回列表</button>
            </p>
          )
        ) : !nodes || !config ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-72" />
            ))}
          </div>
        ) : (
          <NodeList
            nodes={sorted}
            group={current}
            query={query}
            summary={config.show_summary === true}
            onOpen={go}
          />
        )}
      </main>

      <footer className="mt-auto px-4 pt-4 pb-8 text-center text-xs text-muted-foreground">
        {me.site_name || "Monitor"} · 由{" "}
        <a className="hover:text-destructive" href="https://github.com/monitor-probe/monitor" target="_blank" rel="noreferrer">monitor</a>
        {" "}驱动
      </footer>
      <ToTop />
    </div>
  )
}

/** Back to the top, once there is a way to go. */
function ToTop() {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const sync = () => setShown(scrollY > 300)
    sync()
    addEventListener("scroll", sync, { passive: true })
    return () => removeEventListener("scroll", sync)
  }, [])
  if (!shown) return null
  return (
    <button
      aria-label="返回顶部"
      title="返回顶部"
      onClick={() => scrollTo({ top: 0, behavior: "smooth" })}
      className="fixed right-4 bottom-8 z-10 grid size-9 place-items-center rounded-md bg-nav-to/80 text-white hover:bg-brand"
    >
      <ArrowUp className="size-4" />
    </button>
  )
}

// The summary covers the whole group whatever is searched for: its throughput
// line is recorded per group.
function NodeList({ nodes, group, query, summary, onOpen }: {
  nodes: Node[]
  /** null is every node, "" the ungrouped. */
  group: string | null
  query: string
  /** The operator's `show_summary` setting. */
  summary: boolean
  onOpen: (id: number) => void
}) {
  const inGroup = group === null ? nodes : nodes.filter((n) => (n.group ?? "") === group)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = inGroup.filter((n) => {
    const text = [n.name, n.country, n.os, n.group].join(" ").toLowerCase()
    return words.every((w) => text.includes(w))
  })
  return (
    <>
      {summary && <Summary nodes={inGroup} group={group} />}
      {shown.length === 0 ? (
        <p className="border border-dashed bg-card py-16 text-center text-sm text-muted-foreground">
          {nodes.length === 0 ? "还没有节点" : "没有匹配的节点"}
        </p>
      ) : (
        // Keyed by the tab, so a group's cards mount with its nodes as they are
        // now rather than as each card last showed while it was off screen.
        // Prefixed like the tabs: a group named "*" would otherwise share the
        // 首页 tab's key and keep its cards.
        <div key={group === null ? "*" : `=${group}`} className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((n) => (
            <NodeCard key={n.id} node={n} onOpen={onOpen} />
          ))}
        </div>
      )}
    </>
  )
}
