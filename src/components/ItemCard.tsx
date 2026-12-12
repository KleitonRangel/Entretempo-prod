import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Item, Status } from "../types";
import { selectedCoverUrl } from "../lib/cover";
import { TYPE_META } from "../lib/catalog";
import { formatDuration, itemDuration, itemFootnote, itemTimeDetail } from "../lib/time";
import { Cover } from "./Cover";
import { Icon } from "./Icon";

type CardProps = {
  item: Item;
  expanded: boolean;
  dragDisabled: boolean;
  highlighted?: boolean;
  onToggleExpand: () => void;
  onMove: (status: Status) => void;
  onToggleProgress: () => void;
};

export function ItemCard({
  item,
  expanded,
  dragDisabled,
  highlighted = false,
  onToggleExpand,
  onMove,
  onToggleProgress,
}: CardProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id, disabled: dragDisabled });

  const meta = TYPE_META[item.type];
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <article
      ref={setNodeRef}
      id={`item-${item.id}`}
      style={style}
      className={[
        "item-card",
        item.inProgress ? "is-progress" : "",
        expanded ? "is-expanded" : "",
        isDragging ? "is-dragging" : "",
        highlighted ? "just-added" : "",
        item.status === "discarded" ? "is-muted" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Drag handle — absolute positioned for grid layout */}
      {!dragDisabled && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="drag-handle"
          {...attributes}
          {...listeners}
          disabled={dragDisabled}
          aria-label={`Arrastar ${item.title} para reordenar`}
          title={dragDisabled ? "Limpe a busca para reordenar" : "Arrastar para reordenar"}
        >
          <Icon name="grip" size={16} />
        </button>
      )}

      {/* Cover — full width on top */}
      <div className="item-cover-wrap">
        <div
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
          aria-haspopup="dialog"
          onClick={onToggleExpand}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onToggleExpand();
            }
          }}
        >
          <Cover src={selectedCoverUrl(item)} title={item.title} type={item.type} className="item-cover" />
        </div>

        {/* Overlay: progress pill + chevron */}
        {item.inProgress && (
          <span className="progress-pill">
            <span className="pulse-dot" />
            Em andamento
          </span>
        )}
        {item.sample ? <span className="sample-badge">exemplo</span> : null}

        <button
          type="button"
          className={`rail-button chevron-button ${expanded ? "is-open" : ""}`}
          onClick={onToggleExpand}
          aria-expanded={expanded}
          aria-haspopup="dialog"
          aria-label={expanded ? "Fechar detalhes" : "Abrir detalhes"}
        >
          <Icon name="chevronDown" size={17} />
        </button>

        {/* Quick actions overlay */}
        {item.status === "current" && (
          <>
            <button
              type="button"
              className={`rail-button ${item.inProgress ? "is-active" : ""}`}
              onClick={(e) => { e.stopPropagation(); onToggleProgress(); }}
              title={item.inProgress ? "Pausar em andamento" : "Marcar como em andamento"}
              aria-label={item.inProgress ? "Pausar em andamento" : "Marcar como em andamento"}
              aria-pressed={item.inProgress}
            >
              <Icon name={item.inProgress ? "pause" : "play"} size={15} />
            </button>
            <button
              type="button"
              className="rail-button"
              onClick={(e) => { e.stopPropagation(); onMove("finished"); }}
              title="Finalizar"
              aria-label={`Finalizar ${item.title}`}
            >
              <Icon name="check" size={16} />
            </button>
          </>
        )}

        {item.status !== "current" && (
          <button
            type="button"
            className="rail-button"
            onClick={(e) => { e.stopPropagation(); onMove("current"); }}
            title="Voltar para Agora"
            aria-label={`Mover ${item.title} para Agora`}
          >
            <Icon name="arrowUp" size={16} />
          </button>
        )}
      </div>

      {/* Info — below cover */}
      <div className="item-info">
        <div className="item-topline">
          <span className={`type-badge ${meta.className}`}>
            <Icon name={meta.icon} size={13} />
            {meta.label}
          </span>
        </div>

        <h3>{item.title}</h3>

        <div className="item-meta">
          <span className="item-time">
            <Icon name="clock" size={15} />
            {formatDuration(itemDuration(item))}
          </span>
          <span className="meta-sep">·</span>
          <span className="item-detail">{itemTimeDetail(item)}</span>
        </div>

        <p className="item-foot">{itemFootnote(item)}</p>
      </div>
    </article>
  );
}
