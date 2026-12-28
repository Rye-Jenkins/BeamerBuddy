// Undo and redo: a list of plan snapshots (JSON text), with a pointer to the one on screen. Pure.
export function makeHistory(limit = 60) {
  let list = [],
    at = -1;
  return {
    /** Start again from this snapshot (a fresh page). */
    reset(j) {
      list = [j];
      at = 0;
    },
    /** Note the plan as it is now; does nothing when it hasn't changed. Anything undone is dropped. */
    record(j) {
      if (j === list[at]) return false;
      list.splice(at + 1);
      list.push(j);
      if (list.length > limit) list.shift();
      at = list.length - 1;
      return true;
    },
    undo: () => (at > 0 ? list[--at] : null),
    redo: () => (at < list.length - 1 ? list[++at] : null),
    /** The plan as it stands after a snapshot was put back: loading may tidy it, and that isn't a new step. */
    settle(j) {
      if (at >= 0) list[at] = j;
    },
    canUndo: () => at > 0,
    canRedo: () => at < list.length - 1,
  };
}
