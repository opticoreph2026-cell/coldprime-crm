"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ClipboardList, Eye, FolderKanban, Plus, RotateCcw, Save, X } from "lucide-react";
import { Badge, Button, EmptyRow, EmptyState, FormField, Modal, TableSkeleton } from "@/components/ui";
import {
  groupRowsByStage,
  mergeSavedViews,
  readColumnPreferences,
  readCustomViews,
  resolveVisibleColumnKeys,
  sortRowsBy,
  writeColumnPreferences,
  writeCustomViews,
  type ListViewMode,
  type SavedListView,
  type SortDirection,
} from "@/lib/list-view";

export interface ListViewColumn<T> {
  key: string;
  label: string;
  locked?: boolean;
  defaultHidden?: boolean;
  sortable?: boolean;
  sortValue?: (row: T) => string | number | Date | null | undefined;
  cellClassName?: string;
  render: (row: T) => React.ReactNode;
}

export interface ListViewBulkAction<T> {
  id: string;
  label: string;
  variant?: "primary" | "secondary" | "danger";
  onClick: (selectedRows: T[]) => void;
}

export interface ListViewKanbanConfig<T> {
  stages: string[];
  getStage: (row: T) => string;
  renderCard: (row: T) => React.ReactNode;
  onMoveStage?: (row: T, nextStage: string) => void | Promise<void>;
}

export function ListView<T>({
  listKey,
  rows,
  getRowId,
  columns,
  builtInViews = [],
  activeFilters = {},
  onApplyView,
  bulkActions = [],
  kanban,
  loading = false,
  hasActiveFilters = false,
  emptyMessage = "No records yet.",
  emptyFilteredMessage = "No records match the active filters",
  emptyAction,
}: {
  listKey: string;
  rows: T[];
  getRowId: (row: T) => string;
  columns: ListViewColumn<T>[];
  builtInViews?: SavedListView[];
  activeFilters?: Record<string, string>;
  onApplyView?: (view: SavedListView) => void;
  bulkActions?: ListViewBulkAction<T>[];
  kanban?: ListViewKanbanConfig<T>;
  loading?: boolean;
  hasActiveFilters?: boolean;
  emptyMessage?: string;
  emptyFilteredMessage?: string;
  emptyAction?: React.ReactNode;
}) {
  const columnSignature = columns.map((c) => c.key).join("|");
  const allKeys = useMemo(() => columns.map((c) => c.key), [columnSignature]); // eslint-disable-line react-hooks/exhaustive-deps
  const lockedKeys = useMemo(
    () => columns.filter((c) => c.locked).map((c) => c.key),
    [columnSignature] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const defaultVisible = useMemo(
    () => columns.filter((c) => !c.defaultHidden || c.locked).map((c) => c.key),
    [columnSignature] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const [visibleKeys, setVisibleKeys] = useState<string[]>(defaultVisible);
  const [customViews, setCustomViews] = useState<SavedListView[]>([]);
  const [activeViewId, setActiveViewId] = useState<string>(builtInViews[0]?.id ?? "");
  const [viewMode, setViewMode] = useState<ListViewMode>("table");
  const [sortBy, setSortBy] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropStage, setDropStage] = useState<string | null>(null);
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [showSaveViewModal, setShowSaveViewModal] = useState(false);
  const [newViewName, setNewViewName] = useState("");
  const WINDOW_STEP = 200;
  const [windowLimit, setWindowLimit] = useState(WINDOW_STEP);

  useEffect(() => {
    const storedCols = readColumnPreferences(listKey);
    if (storedCols) {
      setVisibleKeys(resolveVisibleColumnKeys(allKeys, lockedKeys, storedCols));
    } else {
      setVisibleKeys(defaultVisible);
    }
    setCustomViews(readCustomViews(listKey));

    let active = true;
    fetch(`/api/saved-views?listKey=${encodeURIComponent(listKey)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (!active || !res || !Array.isArray(res.data)) return;
        const remoteViews: SavedListView[] = res.data.map((v: {
          id: string;
          name: string;
          filters?: Record<string, string>;
          sortBy?: string | null;
          sortDir?: SortDirection | null;
          visibleColumns?: string[];
          viewMode?: ListViewMode;
        }) => ({
          id: v.id,
          name: v.name,
          isBuiltIn: false,
          filters: v.filters || {},
          sortBy: v.sortBy ?? null,
          sortDir: v.sortDir === "desc" ? "desc" : "asc",
          visibleColumns: Array.isArray(v.visibleColumns) ? v.visibleColumns : undefined,
          viewMode: v.viewMode === "kanban" ? "kanban" : "table",
        }));
        setCustomViews(remoteViews);
        writeCustomViews(listKey, remoteViews);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [listKey, allKeys, lockedKeys, defaultVisible]);

  useEffect(() => {
    const rowIds = new Set(rows.map(getRowId));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (rowIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [rows, getRowId]);

  const savedViews = useMemo(
    () => mergeSavedViews(builtInViews, customViews),
    [builtInViews, customViews]
  );

  const visibleColumns = useMemo(() => {
    const set = new Set(visibleKeys);
    return columns.filter((c) => c.locked || set.has(c.key));
  }, [columns, visibleKeys]);

  const sortedRows = useMemo(() => {
    if (!sortBy) return rows;
    const col = columns.find((c) => c.key === sortBy);
    if (!col || !col.sortable) return rows;
    return sortRowsBy(rows, sortBy, sortDir, (row) => (col.sortValue ? col.sortValue(row) : ""));
  }, [rows, columns, sortBy, sortDir]);

  const kanbanBuckets = useMemo(() => {
    if (!kanban || viewMode !== "kanban") return [];
    return groupRowsByStage(sortedRows, kanban.stages, kanban.getStage);
  }, [kanban, viewMode, sortedRows]);

  const toggleSort = (key: string) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortDir("asc");
    }
  };

  const toggleColumn = (key: string) => {
    if (lockedKeys.includes(key)) return;
    const currentSet = new Set(visibleKeys);
    if (currentSet.has(key)) currentSet.delete(key);
    else currentSet.add(key);
    const next = resolveVisibleColumnKeys(allKeys, lockedKeys, Array.from(currentSet));
    setVisibleKeys(next);
    writeColumnPreferences(listKey, next);
  };

  const resetColumns = () => {
    setVisibleKeys(defaultVisible);
    writeColumnPreferences(listKey, defaultVisible);
    setShowColumnMenu(false);
  };

  const applyView = (view: SavedListView) => {
    setActiveViewId(view.id);
    if (view.sortBy !== undefined) setSortBy(view.sortBy);
    if (view.sortDir) setSortDir(view.sortDir);
    if (view.viewMode && (view.viewMode === "table" || kanban)) {
      setViewMode(view.viewMode);
    }
    if (view.visibleColumns && view.visibleColumns.length > 0) {
      const nextCols = resolveVisibleColumnKeys(allKeys, lockedKeys, view.visibleColumns);
      setVisibleKeys(nextCols);
      writeColumnPreferences(listKey, nextCols);
    }
    onApplyView?.(view);
  };

  const handleSaveCustomView = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newViewName.trim();
    if (!cleanName) return;
    const tempId = `custom_${Date.now()}`;
    const newView: SavedListView = {
      id: tempId,
      name: cleanName,
      isBuiltIn: false,
      filters: { ...activeFilters },
      sortBy,
      sortDir,
      visibleColumns: visibleKeys,
      viewMode,
    };
    const next = [...customViews, newView];
    setCustomViews(next);
    writeCustomViews(listKey, next);
    setActiveViewId(tempId);
    setNewViewName("");
    setShowSaveViewModal(false);

    try {
      const res = await fetch("/api/saved-views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listKey,
          name: cleanName,
          filters: activeFilters,
          sortBy,
          sortDir,
          visibleColumns: visibleKeys,
          viewMode,
        }),
      });
      if (res.ok) {
        const created = await res.json();
        setCustomViews((prev) => {
          const synced = prev.map((v) => (v.id === tempId ? { ...v, id: created.id } : v));
          writeCustomViews(listKey, synced);
          return synced;
        });
        setActiveViewId((curr) => (curr === tempId ? created.id : curr));
      }
    } catch {
      // Keep local view cached if offline.
    }
  };

  const deleteCustomView = async (id: string) => {
    const next = customViews.filter((v) => v.id !== id);
    setCustomViews(next);
    writeCustomViews(listKey, next);
    if (activeViewId === id && builtInViews[0]) {
      applyView(builtInViews[0]);
    }
    if (!id.startsWith("custom_")) {
      fetch(`/api/saved-views/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
    }
  };

  const allSelected = sortedRows.length > 0 && sortedRows.every((r) => selectedIds.has(getRowId(r)));
  const selectedRows = useMemo(
    () => sortedRows.filter((r) => selectedIds.has(getRowId(r))),
    [sortedRows, selectedIds, getRowId]
  );

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sortedRows.map(getRowId)));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalColCount = visibleColumns.length + (bulkActions.length > 0 ? 1 : 0);

  return (
    <div className="flex flex-col gap-2.5">
      {/* Saved views + View mode / Column picker bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="region" aria-label="Saved list views">
          {savedViews.map((view) => {
            const active = activeViewId === view.id;
            return (
              <div
                key={view.id}
                className={`inline-flex items-center rounded-md border text-[12px] transition-colors ${
                  active
                    ? "border-[#c7d2fe] bg-[#eef2ff] font-semibold text-[#1e3a8a]"
                    : "border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink"
                }`}
              >
                <button
                  type="button"
                  onClick={() => applyView(view)}
                  className="px-2.5 py-1 text-left"
                >
                  {view.name}
                </button>
                {!view.isBuiltIn && (
                  <button
                    type="button"
                    aria-label={`Delete view ${view.name}`}
                    onClick={() => deleteCustomView(view.id)}
                    className="pr-2 text-ink-muted hover:text-danger"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setNewViewName("");
              setShowSaveViewModal(true);
            }}
          >
            <Plus size={12} /> Save View
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          {kanban && (
            <div className="inline-flex rounded-md border border-line bg-canvas p-0.5" role="group" aria-label="View mode">
              <button
                type="button"
                aria-pressed={viewMode === "table"}
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  viewMode === "table" ? "bg-white text-[#1e3a8a] shadow-xs" : "text-ink-muted hover:text-ink"
                }`}
              >
                <ClipboardList size={12} /> Table
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "kanban"}
                onClick={() => setViewMode("kanban")}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  viewMode === "kanban" ? "bg-white text-[#1e3a8a] shadow-xs" : "text-ink-muted hover:text-ink"
                }`}
              >
                <FolderKanban size={12} /> Kanban
              </button>
            </div>
          )}

          {viewMode === "table" && (
            <div className="relative">
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={showColumnMenu}
                aria-haspopup="dialog"
                onClick={() => setShowColumnMenu((prev) => !prev)}
              >
                <Eye size={13} /> Columns ({visibleColumns.length}/{columns.length})
              </Button>
              {showColumnMenu && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    aria-hidden="true"
                    onMouseDown={() => setShowColumnMenu(false)}
                  />
                  <div
                    role="dialog"
                    aria-label="Visible columns"
                    className="absolute right-0 top-[calc(100%+6px)] z-30 w-56 rounded-md border border-line bg-white p-2 shadow-[0_4px_16px_rgba(0,0,0,0.16)]"
                  >
                    <div className="mb-1.5 flex items-center justify-between border-b border-line pb-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                        Visible Columns
                      </span>
                      <button
                        type="button"
                        onClick={resetColumns}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline"
                      >
                        <RotateCcw size={11} /> Reset
                      </button>
                    </div>
                    <div className="max-h-64 space-y-1 overflow-y-auto">
                      {columns.map((col) => {
                        const checked = col.locked || visibleKeys.includes(col.key);
                        return (
                          <label
                            key={col.key}
                            className={`flex items-center gap-2 rounded px-1.5 py-1 text-[12px] ${
                              col.locked ? "text-ink-muted" : "cursor-pointer text-ink hover:bg-shell"
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="h-3.5 w-3.5 min-h-0"
                              checked={checked}
                              disabled={col.locked}
                              onChange={() => toggleColumn(col.key)}
                            />
                            <span className="truncate">{col.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mass-selection toolbar */}
      {viewMode === "table" && bulkActions.length > 0 && selectedRows.length > 0 && (
        <div
          role="region"
          aria-label="Selected rows actions"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-brand/30 bg-brand-light px-3 py-2 text-[12px]"
        >
          <div className="flex items-center gap-2 font-semibold text-brand-dark">
            <span>{selectedRows.length} selected on this page</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-[11px] font-medium text-brand-dark underline"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {bulkActions.map((act) => (
              <Button
                key={act.id}
                variant={act.variant || "secondary"}
                size="sm"
                onClick={() => act.onClick(selectedRows)}
              >
                {act.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* Body */}
      {!loading && sortedRows.length === 0 && !hasActiveFilters ? (
        <EmptyState message={emptyMessage} action={emptyAction} />
      ) : viewMode === "kanban" && kanban ? (
        <div className="flex gap-3 overflow-x-auto pb-2" role="region" aria-label="Kanban board">
          {kanbanBuckets.map(({ stage, items }) => {
            const isOver = dropStage === stage;
            return (
              <section
                key={stage}
                aria-label={`${stage} stage`}
                onDragOver={(e) => {
                  if (!kanban.onMoveStage) return;
                  e.preventDefault();
                  if (dropStage !== stage) setDropStage(stage);
                }}
                onDragLeave={() => {
                  if (dropStage === stage) setDropStage(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropStage(null);
                  const movedId = draggingId;
                  setDraggingId(null);
                  if (!movedId || !kanban.onMoveStage) return;
                  const targetRow = sortedRows.find((r) => getRowId(r) === movedId);
                  if (targetRow && kanban.getStage(targetRow) !== stage) {
                    kanban.onMoveStage(targetRow, stage);
                  }
                }}
                className={`flex min-h-[260px] w-72 shrink-0 flex-col rounded-md border p-2.5 transition-colors ${
                  isOver ? "border-brand bg-brand-light/40" : "border-line bg-[#fafaf9]"
                }`}
              >
                <div className="mb-2 flex items-center justify-between border-b border-line pb-1.5">
                  <span className="truncate text-[12px] font-semibold text-ink">{stage}</span>
                  <Badge color="gray">{items.length}</Badge>
                </div>
                <div className="flex flex-1 flex-col gap-2">
                  {items.map((row) => {
                    const id = getRowId(row);
                    return (
                      <div
                        key={id}
                        draggable={Boolean(kanban.onMoveStage)}
                        onDragStart={() => setDraggingId(id)}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDropStage(null);
                        }}
                        className="rounded border border-line bg-white p-2.5 text-[12px] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                      >
                        {kanban.renderCard(row)}
                        {kanban.onMoveStage && (
                          <div className="mt-2 border-t border-[#ecebea] pt-2">
                            <label className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                              <span>Stage</span>
                              <select
                                aria-label={`Move stage for ${id}`}
                                value={kanban.getStage(row)}
                                onChange={(e) => kanban.onMoveStage?.(row, e.target.value)}
                                className="min-h-0 max-w-[160px] px-1.5 py-0.5 text-[11px]"
                              >
                                {kanban.stages.map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </label>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {items.length === 0 && (
                    <div className="flex flex-1 items-center justify-center rounded border border-dashed border-line p-3 text-[11px] text-ink-muted">
                      Empty stage
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : loading && sortedRows.length === 0 ? (
        <TableSkeleton rows={8} cols={Math.max(4, totalColCount)} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
        <table className="!border-0">
          <thead>
            <tr>
              {bulkActions.length > 0 && (
                <th className="w-9">
                  <input
                    type="checkbox"
                    aria-label="Select all visible rows"
                    className="h-3.5 w-3.5 min-h-0"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                  />
                </th>
              )}
              {visibleColumns.map((col) => {
                const isSorted = sortBy === col.key;
                const ariaSort = !col.sortable
                  ? undefined
                  : isSorted
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none";
                return (
                  <th key={col.key} aria-sort={ariaSort}>
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className="inline-flex items-center gap-1 text-left uppercase tracking-[0.045em] text-ink-muted hover:text-ink"
                      >
                        <span>{col.label}</span>
                        {isSorted && (sortDir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedRows.slice(0, windowLimit).map((row) => {
              const id = getRowId(row);
              const checked = selectedIds.has(id);
              return (
                <tr key={id} className={`group text-[13px] ${checked ? "bg-[#eef2ff]/60" : ""}`}>
                  {bulkActions.length > 0 && (
                    <td className="w-9">
                      <input
                        type="checkbox"
                        aria-label={`Select row ${id}`}
                        className="h-3.5 w-3.5 min-h-0"
                        checked={checked}
                        onChange={() => toggleSelectRow(id)}
                      />
                    </td>
                  )}
                  {visibleColumns.map((col) => (
                    <td key={col.key} className={col.cellClassName}>
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
            {sortedRows.length === 0 && (
              <EmptyRow
                colSpan={totalColCount}
                message={emptyFilteredMessage}
              />
            )}
            {sortedRows.length > windowLimit && (
              <tr>
                <td colSpan={totalColCount} className="bg-canvas py-2 text-center text-[12px]">
                  <span className="mr-3 text-ink-muted tabular-nums">
                    Showing {Math.min(windowLimit, sortedRows.length)} of {sortedRows.length} rows
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setWindowLimit((prev) => prev + WINDOW_STEP)}
                  >
                    Show {Math.min(WINDOW_STEP, sortedRows.length - windowLimit)} more
                  </Button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      )}

      <Modal
        open={showSaveViewModal}
        title="Save Current View"
        onClose={() => setShowSaveViewModal(false)}
        width={400}
      >
        <form onSubmit={handleSaveCustomView}>
          <FormField label="View Name" required>
            <input
              className="w-full"
              placeholder="e.g. Cebu Accredited Contractors"
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              required
            />
          </FormField>
          <p className="mb-4 text-[12px] text-ink-muted">
            Saves your current filters, view mode, sort order, and visible column layout in this browser.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setShowSaveViewModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit">
              <Save size={13} /> Save View
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
