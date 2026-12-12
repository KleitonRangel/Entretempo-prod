import { useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Item, NewItemInput, Status, ToastState } from "./types";
import { STATUS_META, TYPE_META } from "./lib/catalog";

import {
  clearSupabase,
  createItem,
  loadFromSupabase,
  seedItems,
  syncToSupabase,
} from "./lib/storage";
import { getSession, onAuthChange, signOut } from "./lib/auth";
import { getCoverOptions } from "./lib/api";
import { formatCompact, itemDuration } from "./lib/time";
import { AddItemModal } from "./components/AddItemModal";
import { CoverPicker } from "./components/CoverPicker";
import { DataModal } from "./components/DataModal";
import { Icon } from "./components/Icon";
import { ItemCard } from "./components/ItemCard";
import { ItemDetailsModal } from "./components/ItemDetailsModal";
import { LoginScreen } from "./components/LoginScreen";
import { Toast } from "./components/Toast";

const TABS: Status[] = ["current", "finished", "discarded"];

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32" width="30" height="30">
        <defs>
          <linearGradient id="brand-gradient" x1="4" y1="4" x2="28" y2="28">
            <stop stopColor="#c3b8ff" />
            <stop offset="1" stopColor="#6f5ee0" />
          </linearGradient>
        </defs>
        <circle
          cx="16"
          cy="16"
          r="10"
          fill="none"
          stroke="url(#brand-gradient)"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeDasharray="47 16"
          transform="rotate(-38 16 16)"
        />
        <path d="M14.2 11.6 21 16l-6.8 4.4V11.6Z" fill="url(#brand-gradient)" />
        <circle cx="16" cy="16" r="1.9" fill="#0a0a0c" />
      </svg>
    </span>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [items, setItems] = useState<Item[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const [coverItemId, setCoverItemId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [showSampleNote, setShowSampleNote] = useState(true);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"current" | "finished" | "discarded">("current");
  const searchRef = useRef<HTMLInputElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | null>(null);
  const repairedCovers = useRef<Set<string>>(new Set());

  const userId = session?.user.id ?? null;

  const isMac =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform);

  // Sessão do Supabase Auth (persistida pelo próprio cliente).
  useEffect(() => {
    let active = true;

    getSession()
      .then((current) => {
        if (active) setSession(current);
      })
      .catch(() => {
        if (active) setSession(null);
      });

    const unsubscribe = onAuthChange((next) => setSession(next));

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Carrega os itens do usuário autenticado (ou usa exemplos na primeira vez).
  useEffect(() => {
    if (!userId) {
      setItems([]);
      setItemsLoading(false);
      return;
    }

    let cancelled = false;
    setItemsLoading(true);

    loadFromSupabase(userId)
      .then((cloud) => {
        if (cancelled) return;
        setItems(cloud.length > 0 ? cloud : seedItems());
        setItemsLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setItems(seedItems());
        setItemsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Recupera capas que ficaram em formato ruim: itens do HowLongToBeat que
  // foram migrados para arte horizontal (ou estão sem capa) voltam para a box
  // art oficial 2:3. Uma tentativa por item/sessão.
  useEffect(() => {
    if (!userId || itemsLoading) return;

    const pending = items.filter(
      (item) =>
        item.type === "game" &&
        (!item.coverUrl ||
          (item.source === "HowLongToBeat" && item.coverSource !== "HowLongToBeat") ||
          item.coverSource === "RAWG") &&
        !repairedCovers.current.has(item.id),
    );

    if (pending.length === 0) return;

    for (const item of pending.slice(0, 12)) {
      repairedCovers.current.add(item.id);

      getCoverOptions(item.title)
        .then((options) => {
          // Prefere a box art do HLTB; senão qualquer capa vertical.
          const cover =
            options.find(
              (option) => option.portrait && option.source === "HowLongToBeat",
            ) ?? options.find((option) => option.portrait);
          if (cover && cover.url !== item.coverUrl) {
            patchItem(item.id, { coverUrl: cover.url, coverSource: cover.source });
          }
        })
        .catch(() => {
          // Sem rede agora: tenta de novo na próxima sessão.
          repairedCovers.current.delete(item.id);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, userId, itemsLoading]);

  // Sincroniza alterações com o Supabase (debounce para evitar excesso).
  useEffect(() => {
    if (!userId || itemsLoading) return;

    const timer = window.setTimeout(() => {
      void syncToSupabase(items, userId);
    }, 500);

    return () => window.clearTimeout(timer);
  }, [items, userId, itemsLoading]);

  useEffect(() => {
    if (!highlightId) return;
    const element = document.getElementById(`item-${highlightId}`);
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => setHighlightId(null), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable='true']");

      if (typing) return;

      if (event.key === "/" || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")) {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }

      if (
        event.key.toLowerCase() === "n" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !addOpen &&
        !dataOpen
      ) {
        event.preventDefault();
        setAddOpen(true);
      }
    };

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [addOpen, dataOpen]);

  const counts = useMemo(() => {
    return TABS.reduce(
      (accumulator, status) => {
        accumulator[status] = items.filter((item) => item.status === status).length;
        return accumulator;
      },
      { current: 0, finished: 0, discarded: 0 } as Record<Status, number>,
    );
  }, [items]);

  const activeMeta = STATUS_META[activeTab];

  // Grid width hint — limits columns for large grids to prevent full-width stretch
  const gridCountAttr = (count: number) => (count > 6 ? "large" : String(count));

  const currentItems = useMemo(
    () => items.filter((item) => item.status === "current"),
    [items],
  );

  const inProgressItems = currentItems.filter((item) => item.inProgress);
  const queueItems = currentItems.filter((item) => !item.inProgress);
  const finishedItems = useMemo(
    () => items.filter((item) => item.status === "finished"),
    [items],
  );
  const discardedItems = useMemo(
    () => items.filter((item) => item.status === "discarded"),
    [items],
  );

  const currentMinutes = useMemo(
    () => currentItems.reduce((total, item) => total + (itemDuration(item) ?? 0), 0),
    [currentItems],
  );

  const coverItem = coverItemId ? items.find((item) => item.id === coverItemId) ?? null : null;

  function notify(
    message: string,
    options?: { tone?: "default" | "danger"; action?: ToastState["action"]; duration?: number },
  ) {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({
      id: Date.now(),
      message,
      tone: options?.tone,
      action: options?.action,
    });

    toastTimer.current = window.setTimeout(
      () => setToast(null),
      options?.duration ?? (options?.action ? 6500 : 3200),
    );
  }

  function nextOrder(status: Status): number {
    return (
      Math.max(
        -1,
        ...items.filter((item) => item.status === status).map((item) => item.order),
      ) + 1
    );
  }

  function patchItem(id: string, patch: Partial<Item>) {
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
      ),
    );
  }

  function addItem(input: NewItemInput) {
    const item = createItem(input, nextOrder("current"));
    setItems((current) => [...current, item]);
    setSearch("");
    setExpandedId(null);
    setAddOpen(false);
    setHighlightId(item.id);
    notify(`${item.title} entrou na sua lista.`, {
      action: {
        label: "Desfazer",
        run: () => {
          setItems((current) => current.filter((entry) => entry.id !== item.id));
          setHighlightId(null);
        },
      },
    });
  }

  function toggleProgress(id: string) {
    const current = items.find((item) => item.id === id);
    if (!current || current.status !== "current") return;

    patchItem(id, { inProgress: !current.inProgress });
    notify(
      current.inProgress
        ? `${current.title} saiu de "em andamento".`
        : `${current.title} está em andamento.`,
    );
  }

  function moveItem(id: string, status: Status) {
    const previous = items.find((item) => item.id === id);
    if (!previous || previous.status === status) return;

    const order = nextOrder(status);
    const now = Date.now();

    setItems((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              status,
              order,
              inProgress: false,
              finishedAt: status === "finished" ? now : null,
              discardedAt: status === "discarded" ? now : null,
              updatedAt: now,
            }
          : item,
      ),
    );

    if (expandedId === id) setExpandedId(null);

    const message =
      status === "finished"
        ? `${previous.title} foi finalizado.`
        : status === "discarded"
          ? `${previous.title} foi descartado.`
          : `${previous.title} voltou para Agora.`;

    notify(message, {
      action: {
        label: "Desfazer",
        run: () =>
          setItems((current) =>
            current.map((item) => (item.id === id ? previous : item)),
          ),
      },
    });
  }

  function deleteItem(id: string) {
    const previous = items.find((item) => item.id === id);
    if (!previous) return;

    setItems((current) => current.filter((item) => item.id !== id));
    if (expandedId === id) setExpandedId(null);
    if (coverItemId === id) setCoverItemId(null);

    notify(`${previous.title} foi excluído.`, {
      tone: "danger",
      action: {
        label: "Desfazer",
        run: () => setItems((current) => [...current, previous]),
      },
    });
  }

  function clearSamples() {
    setItems((current) => current.filter((item) => !item.sample));
    setShowSampleNote(false);
    setExpandedId(null);
    notify("Itens de exemplo removidos. A lista é toda sua.");
  }

  function clearAll() {
    setItems([]);
    setExpandedId(null);
    setCoverItemId(null);
    setShowSampleNote(false);
    if (userId) void clearSupabase(userId);
  }

  const sampleCount = items.filter((item) => item.sample).length;

  if (session === undefined) {
    return (
      <div className="auth-shell">
        <div className="ambient ambient-one" />
        <div className="ambient ambient-two" />
        <div className="grain" />
        <div className="auth-card is-loading">
          <span className="spinner" />
          <p>Verificando sua sessão…</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return <LoginScreen />;
  }

  const expandedItem = expandedId
    ? items.find((item) => item.id === expandedId) ?? null
    : null;

  return (
    <div className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <div className="grain" />

      <header className="site-header">
        <a
          className="brand"
          href="/"
          onClick={(event) => {
            event.preventDefault();
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          aria-label="Entretempo — início"
        >
          <BrandMark />
          <span className="brand-word">entretempo</span>
        </a>

        <div className="header-actions">
          <button
            type="button"
            className="ghost-button"
            onClick={() => setDataOpen(true)}
            title="Backup e armazenamento"
            data-hide-sticky
          >
            <Icon name="database" size={16} />
            <span>Dados</span>
          </button>
          <button type="button" className="primary-button" onClick={() => setAddOpen(true)}>
            <Icon name="plus" size={17} />
            <span>Adicionar item</span>
          </button>
          <button
            type="button"
            className="ghost-button"
            onClick={() => void signOut()}
            title={session.user.email ? `Sair de ${session.user.email}` : "Sair da conta"}
            data-hide-sticky
          >
            <Icon name="logout" size={16} />
            <span>Sair</span>
          </button>
        </div>
      </header>

      <main className="content">
        <section className="hero" ref={heroRef}>
          <div className="hero-copy">
            <p className="eyebrow">Sua fila pessoal</p>
            <h1>
              O que vem
              <br />
              a seguir?
            </h1>
            <p className="subtitle">
              Jogos, filmes e séries esperando por você — na ordem certa.
            </p>
            {inProgressItems.length > 0 && (
              <p className="now-line">
                <span className="pulse-dot" />
                <span>Em andamento:</span>
                <strong>{inProgressItems[0].title}</strong>
                {inProgressItems.length > 1 ? (
                  <span className="now-more">+{inProgressItems.length - 1}</span>
                ) : null}
              </p>
            )}
          </div>

          <div className="hero-stats">
            <div className="stat">
              <span className="stat-value">{counts.current}</span>
              <span className="stat-label">
                {counts.current === 1 ? "item na fila" : "itens na fila"}
              </span>
            </div>
            <span className="stat-divider" />
            <div className="stat">
              <span className="stat-value accent">
                {currentMinutes > 0 ? `≈ ${formatCompact(currentMinutes)}` : "—"}
              </span>
              <span className="stat-label">para colocar em dia</span>
            </div>
            <span className="stat-line" />
          </div>
        </section>

        {/* Tabs row — sticky when scrolled past hero */}
        <div className="tabs-row">
          <nav className="tabs" aria-label="Status da lista">
            {TABS.map((status) => (
              <button
                key={status}
                type="button"
                className={`${activeTab === status ? "tab is-active" : "tab"}`}
                onClick={() => setActiveTab(status)}
              >
                {STATUS_META[status].label}
                <span>{counts[status]}</span>
              </button>
            ))}
          </nav>

          <label className="search-field">
            <Icon name="search" size={17} />
            <input
              ref={searchRef}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar na lista..."
              aria-label="Buscar na lista"
              spellCheck={false}
            />
            {search ? (
              <button
                type="button"
                className="clear-search"
                onClick={() => setSearch("")}
                aria-label="Limpar busca"
              >
                <Icon name="close" size={13} />
              </button>
            ) : (
              <kbd>{isMac ? "⌘ K" : "Ctrl K"}</kbd>
            )}
          </label>
        </div>

        {/* Tab content */}
        {activeTab === "current" && (
          <section className="list-section">
            <div className="list-heading">
              <div>
                <h2>{activeMeta.label}</h2>
                <p>{activeMeta.description}</p>
              </div>
              <div className="list-tools">
                {inProgressItems.length > 0 ? (
                  <span className="progress-count">
                    <span className="pulse-dot" />
                    {inProgressItems.length} em andamento
                  </span>
                ) : null}
              </div>
            </div>

            {showSampleNote && sampleCount > 0 ? (
              <div className="sample-note">
                <span className="sample-note-icon">
                  <Icon name="sparkle" size={16} />
                </span>
                <p>
                  estes são <strong>itens de exemplo</strong>. Edite, comece do zero.
                </p>
                <button type="button" className="text-button" onClick={clearSamples}>
                  Começar do zero
                </button>
                <button
                  type="button"
                  className="icon-button small"
                  onClick={() => setShowSampleNote(false)}
                  aria-label="Ocultar aviso de exemplos"
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            ) : null}

            {/* Em andamento */}
            {inProgressItems.length > 0 && (
              <div className="item-section">
                <div className="section-header">
                  <h3>Em andamento</h3>
                  <span>O que você está consumindo agora</span>
                </div>
                <div className="item-grid" data-count={gridCountAttr(inProgressItems.length)}>
                  {inProgressItems.map((item) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      expanded={expandedId === item.id}
                      dragDisabled={true}
                      highlighted={highlightId === item.id}
                      onToggleExpand={() =>
                        setExpandedId((current) => (current === item.id ? null : item.id))
                      }
                      onMove={(status) => moveItem(item.id, status)}
                      onToggleProgress={() => toggleProgress(item.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Fila */}
            {queueItems.length > 0 && (
              <div className="item-section">
                <div className="section-header">
                  <h3>Fila</h3>
                  <span>O que ainda vai começar</span>
                </div>
                <div className="item-grid" data-count={gridCountAttr(queueItems.length)}>
                  {queueItems.map((item) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      expanded={expandedId === item.id}
                      dragDisabled={true}
                      highlighted={highlightId === item.id}
                      onToggleExpand={() =>
                        setExpandedId((current) => (current === item.id ? null : item.id))
                      }
                      onMove={(status) => moveItem(item.id, status)}
                      onToggleProgress={() => toggleProgress(item.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {inProgressItems.length === 0 && queueItems.length === 0 && (
              <div className="empty-state">
                <span className="empty-icon">
                  <Icon name={search ? "search" : TYPE_META.game.icon} size={24} />
                </span>
                <h3>{search ? "Nenhum item encontrado" : "Nada na fila ainda"}</h3>
                <p>
                  {search
                    ? `Nada na lista combina com "${search.trim()}".`
                    : "Adicione jogos, filmes ou séries para começar."}
                </p>
                {search ? (
                  <button type="button" className="text-button" onClick={() => setSearch("")}>
                    <Icon name="arrowLeft" size={15} />
                    Limpar busca
                  </button>
                ) : (
                  <button type="button" className="primary-button" onClick={() => setAddOpen(true)}>
                    <Icon name="plus" size={16} />
                    Adicionar primeiro item
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {activeTab === "finished" && (
          <section className="list-section">
            <div className="list-heading">
              <div>
                <h2>{activeMeta.label}</h2>
                <p>{activeMeta.description}</p>
              </div>
            </div>

            {finishedItems.length > 0 ? (
              <div className="item-grid" data-count={gridCountAttr(finishedItems.length)}>
                {finishedItems.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    expanded={expandedId === item.id}
                    dragDisabled={true}
                    highlighted={highlightId === item.id}
                    onToggleExpand={() =>
                      setExpandedId((current) => (current === item.id ? null : item.id))
                    }
                    onMove={(status) => moveItem(item.id, status)}
                    onToggleProgress={() => toggleProgress(item.id)}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span className="empty-icon">
                  <Icon name={search ? "search" : TYPE_META.game.icon} size={24} />
                </span>
                <h3>{search ? "Nenhum item encontrado" : "Nada finalizado ainda"}</h3>
                <p>
                  {search
                    ? `Nada na lista combina com "${search.trim()}".`
                    : "Itens finalizados aparecerão aqui."}
                </p>
                {search ? (
                  <button type="button" className="text-button" onClick={() => setSearch("")}>
                    <Icon name="arrowLeft" size={15} />
                    Limpar busca
                  </button>
                ) : (
                  <button type="button" className="primary-button" onClick={() => setAddOpen(true)}>
                    <Icon name="plus" size={16} />
                    Adicionar primeiro item
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {activeTab === "discarded" && (
          <section className="list-section">
            <div className="list-heading">
              <div>
                <h2>{activeMeta.label}</h2>
                <p>{activeMeta.description}</p>
              </div>
            </div>

            {discardedItems.length > 0 ? (
              <div className="item-grid" data-count={gridCountAttr(discardedItems.length)}>
                {discardedItems.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    expanded={expandedId === item.id}
                    dragDisabled={true}
                    highlighted={highlightId === item.id}
                    onToggleExpand={() =>
                      setExpandedId((current) => (current === item.id ? null : item.id))
                    }
                    onMove={(status) => moveItem(item.id, status)}
                    onToggleProgress={() => toggleProgress(item.id)}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span className="empty-icon">
                  <Icon name={search ? "search" : TYPE_META.game.icon} size={24} />
                </span>
                <h3>{search ? "Nenhum item encontrado" : "Nada descartado ainda"}</h3>
                <p>
                  {search
                    ? `Nada na lista combina com "${search.trim()}".`
                    : "Itens descartados aparecerão aqui."}
                </p>
                {search ? (
                  <button type="button" className="text-button" onClick={() => setSearch("")}>
                    <Icon name="arrowLeft" size={15} />
                    Limpar busca
                  </button>
                ) : (
                  <button type="button" className="primary-button" onClick={() => setAddOpen(true)}>
                    <Icon name="plus" size={16} />
                    Adicionar primeiro item
                  </button>
                )}
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="site-footer">
        <span>entretempo — seu tempo, bem gasto.</span>
        <button type="button" className="footer-link" onClick={() => setDataOpen(true)}>
          <Icon name="database" size={13} />
          Backup e dados
        </button>
      </footer>

      {addOpen ? (
        <AddItemModal onClose={() => setAddOpen(false)} onAdd={addItem} />
      ) : null}

      {dataOpen ? (
        <DataModal
          items={items}
          onImport={(imported) => {
            setItems(imported);
            setExpandedId(null);
            setShowSampleNote(false);
            notify(`${imported.length} itens importados.`);
          }}
          onClear={clearAll}
          onClose={() => setDataOpen(false)}
        />
      ) : null}

      {expandedItem ? (
        <ItemDetailsModal
          item={expandedItem}
          onClose={() => setExpandedId(null)}
          onPatch={(patch) => patchItem(expandedItem.id, patch)}
          onOpenCover={() => setCoverItemId(expandedItem.id)}
          onMove={(status) => moveItem(expandedItem.id, status)}
          onDelete={() => deleteItem(expandedItem.id)}
          onToggleProgress={() => toggleProgress(expandedItem.id)}
        />
      ) : null}

      {coverItem ? (
        <CoverPicker
          type={coverItem.type}
          initialQuery={coverItem.title}
          currentCover={coverItem.coverUrl}
          onSelect={(coverUrl, source) =>
            patchItem(coverItem.id, { coverUrl, coverSource: source })
          }
          onClose={() => setCoverItemId(null)}
        />
      ) : null}

      {toast ? <Toast toast={toast} onClose={() => setToast(null)} /> : null}
    </div>
  );
}
