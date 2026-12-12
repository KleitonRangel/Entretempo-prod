import { useEffect, useState } from "react";
import type { MediaType, SearchResult } from "../types";
import { TYPE_META } from "../lib/catalog";
import { getCoverOptions, searchTitles, type CoverOption } from "../lib/api";
import { Cover } from "./Cover";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

export function CoverPicker({
  type,
  initialQuery,
  currentCover,
  onSelect,
  onClose,
}: {
  type: MediaType;
  initialQuery: string;
  currentCover: string;
  onSelect: (coverUrl: string, source: string) => void;
  onClose: () => void;
}) {
  const isGame = type === "game";
  const [query, setQuery] = useState(initialQuery);
  const [activeTitle, setActiveTitle] = useState(initialQuery);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [manualUrl, setManualUrl] = useState(currentCover);
  const [nonce, setNonce] = useState(0);
  const [titleCovers, setTitleCovers] = useState<CoverOption[]>([]);
  const [titleCoversLoading, setTitleCoversLoading] = useState(false);

  // Para jogos, busca capas reais do título ativo (box art vertical), não a
  // arte promocional horizontal que aparece nos resultados de busca.
  useEffect(() => {
    if (!isGame || activeTitle.trim().length < 2) {
      setTitleCovers([]);
      setTitleCoversLoading(false);
      return;
    }

    const controller = new AbortController();
    setTitleCoversLoading(true);

    getCoverOptions(activeTitle, controller.signal)
      .then((options) => {
        if (controller.signal.aborted) return;
        setTitleCovers(options);
        setTitleCoversLoading(false);
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setTitleCovers([]);
        setTitleCoversLoading(false);
      });

    return () => controller.abort();
  }, [isGame, activeTitle]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      setError("");
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    setError("");

    const timer = window.setTimeout(() => {
      searchTitles(type, trimmed, controller.signal)
        .then((found) => {
          setResults(found);
          setSearching(false);
        })
        .catch((reason: unknown) => {
          if (reason instanceof DOMException && reason.name === "AbortError") return;
          setResults([]);
          setError(reason instanceof Error ? reason.message : "A busca falhou.");
          setSearching(false);
        });
    }, 250);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, type, nonce]);

  function applyManual() {
    const trimmed = manualUrl.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setError("Use um endereço de imagem começando com http:// ou https://.");
      return;
    }
    onSelect(trimmed, "manual");
    onClose();
  }

  function chooseTitle(title: string) {
    setActiveTitle(title);
    document.getElementById("cover-suggestions")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  const portraitCovers = titleCovers.filter((option) => option.portrait);
  const shownCovers = portraitCovers.length > 0 ? portraitCovers : titleCovers;
  const onlyHorizontal = portraitCovers.length === 0 && titleCovers.length > 0;
  const optionCount = `${shownCovers.length} ${shownCovers.length === 1 ? "opção" : "opções"}`;

  return (
    <Modal
      eyebrow="Personalizar"
      title="Trocar capa"
      size="md"
      onClose={onClose}
      footer={
        <div className="modal-footer-row">
          {currentCover ? (
            <button
              type="button"
              className="text-button is-danger"
              onClick={() => {
                onSelect("", "");
                onClose();
              }}
            >
              <Icon name="trash" size={14} />
              Remover capa
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="secondary-button" onClick={onClose}>
            Fechar
          </button>
        </div>
      }
    >
      <div className="cover-picker">
        <p className="search-hint">
          {isGame
            ? `Capas de “${activeTitle}”. Escolha a que combina melhor com o card.`
            : `Buscando capas de ${TYPE_META[type].plural.toLowerCase()} para “${initialQuery}”.`}
        </p>

        {isGame ? (
          <section className="cover-suggestions" id="cover-suggestions">
            <div className="results-head">
              <h3>Capas de “{activeTitle}”</h3>
              {titleCoversLoading ? (
                <span>carregando...</span>
              ) : shownCovers.length > 0 ? (
                <span>{optionCount}</span>
              ) : null}
            </div>

            {titleCoversLoading ? (
              <div className="result-grid result-grid-small" aria-hidden="true">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div className="result-skeleton" key={index}>
                    <span className="skeleton-cover" />
                    <span className="skeleton-line" />
                  </div>
                ))}
              </div>
            ) : shownCovers.length > 0 ? (
              <div className="result-grid result-grid-small">
                {shownCovers.map((option) => (
                  <button
                    type="button"
                    className={`result-card ${option.url === currentCover ? "is-selected" : ""}`}
                    key={option.url}
                    onClick={() => {
                      onSelect(option.url, option.source);
                      onClose();
                    }}
                  >
                    <Cover
                      src={option.url}
                      title={`${activeTitle} — ${option.label}`}
                      type={type}
                      className="result-cover"
                    />
                    <span className="result-copy">
                      <strong>{option.label}</strong>
                      <small>{option.source}</small>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}

            {onlyHorizontal ? (
              <p className="field-note">
                Só encontramos arte promocional (horizontal) para este título. Uma capa vertical pode
                vir de outro resultado abaixo.
              </p>
            ) : null}
          </section>
        ) : null}

        <label className="search-input">
          <Icon name="search" size={17} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isGame ? "Buscar outro jogo..." : "Buscar outro título..."}
            autoComplete="off"
            spellCheck={false}
          />
          {searching ? <span className="spinner" aria-label="Buscando" /> : null}
          {query ? (
            <button
              type="button"
              className="clear-search"
              onClick={() => setQuery("")}
              aria-label="Limpar busca"
            >
              <Icon name="close" size={13} />
            </button>
          ) : null}
        </label>

        {error && !searching ? (
          <div className="inline-warning">
            <Icon name="info" size={15} />
            <span>{error}</span>
            <button
              type="button"
              className="text-button"
              onClick={() => setNonce((value) => value + 1)}
            >
              Tentar de novo
            </button>
          </div>
        ) : null}

        {searching && results.length === 0 ? (
          <div className="result-grid result-grid-small" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, index) => (
              <div className="result-skeleton" key={index}>
                <span className="skeleton-cover" />
                <span className="skeleton-line" />
              </div>
            ))}
          </div>
        ) : results.length > 0 ? (
          isGame ? (
            <>
              <div className="results-head">
                <h3>Trocar de jogo</h3>
                <span>{results.length} resultados</span>
              </div>
              <div className="cover-title-list">
                {results.map((result) => (
                  <button
                    type="button"
                    className={`cover-title-row ${result.title === activeTitle ? "is-active" : ""}`}
                    key={`${result.type}-${result.id}`}
                    onClick={() => chooseTitle(result.title)}
                  >
                    <span className="cover-title-copy">
                      <strong>{result.title}</strong>
                      <small>
                        {result.year ?? "—"} · {result.source}
                      </small>
                    </span>
                    {result.title === activeTitle ? (
                      <span className="cover-title-check">
                        <Icon name="check" size={15} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="result-grid result-grid-small">
              {results.map((result) => (
                <button
                  type="button"
                  className={`result-card ${result.coverUrl === currentCover ? "is-selected" : ""}`}
                  key={`${result.type}-${result.id}`}
                  onClick={() => {
                    if (!result.coverUrl) return;
                    onSelect(result.coverUrl, result.source);
                    onClose();
                  }}
                >
                  <Cover
                    src={result.thumbUrl || result.coverUrl}
                    title={result.title}
                    type={type}
                    className="result-cover"
                  />
                  <span className="result-copy">
                    <strong>{result.title}</strong>
                    <small>
                      {result.year ?? "—"} · {result.source}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          )
        ) : query.trim().length >= 2 ? (
          <div className="search-state compact">
            <div>
              <strong>Nenhuma capa encontrada</strong>
              <p>Tente outro nome ou cole uma URL de imagem abaixo.</p>
            </div>
          </div>
        ) : null}

        <div className="manual-cover">
          <span className="manual-cover-label">Ou use uma URL de imagem</span>
          <div className="manual-cover-row">
            <input
              className="text-input"
              value={manualUrl}
              onChange={(event) => setManualUrl(event.target.value)}
              placeholder="https://exemplo.com/capa.jpg"
              inputMode="url"
            />
            <button type="button" className="secondary-button" onClick={applyManual}>
              Aplicar
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
