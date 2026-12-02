function isInteractiveTarget(target: EventTarget | null, cell: HTMLTableCellElement) {
  return (
    target instanceof HTMLElement &&
    target !== cell &&
    Boolean(target.closest("button, input, select, textarea, a, [contenteditable='true']"))
  );
}

export function focusGridCell(target: EventTarget | null, root: HTMLElement) {
  if (!(target instanceof HTMLElement)) return;
  const cell = target.closest<HTMLTableCellElement>("td");
  if (!cell || !root.contains(cell) || isInteractiveTarget(target, cell)) return;
  cell.tabIndex = 0;
  cell.dataset.gridCell = "true";
  cell.focus();
}

export function moveGridFocus(cell: HTMLTableCellElement, key: string) {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return false;
  if (isInteractiveTarget(document.activeElement, cell)) return false;

  const table = cell.closest("table");
  const row = cell.closest<HTMLTableRowElement>("tbody tr");
  if (!table || !row) return false;

  const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tbody tr"))
    .map((candidate) =>
      Array.from(candidate.cells).filter(
        (candidateCell): candidateCell is HTMLTableCellElement =>
          candidateCell instanceof HTMLTableCellElement,
      ),
    )
    .filter((cells) => cells.length > 0 && cells.every((candidate) => candidate.colSpan === 1));
  const rowIndex = rows.findIndex((cells) => cells.includes(cell));
  const cellIndex = rows[rowIndex]?.indexOf(cell) ?? -1;
  if (rowIndex < 0 || cellIndex < 0) return false;

  let nextCell: HTMLTableCellElement | undefined;
  if (key === "ArrowLeft" || key === "ArrowRight") {
    nextCell = rows[rowIndex][cellIndex + (key === "ArrowRight" ? 1 : -1)];
  } else {
    const rowStep = key === "ArrowDown" ? 1 : -1;
    for (let nextRowIndex = rowIndex + rowStep; nextRowIndex >= 0 && nextRowIndex < rows.length; nextRowIndex += rowStep) {
      nextCell = rows[nextRowIndex][cellIndex];
      if (nextCell) break;
    }
  }
  if (!nextCell) return false;

  nextCell.tabIndex = 0;
  nextCell.dataset.gridCell = "true";
  nextCell.focus();
  return true;
}
