const MISSING = Symbol('missing');

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  if (value === MISSING) return MISSING;
  return JSON.parse(JSON.stringify(value));
}

function equal(left, right) {
  if (left === right) return true;
  if (left === MISSING || right === MISSING || left === null || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) &&
      left.length === right.length && left.every((value, index) => equal(value, right[index]));
  }
  if (isPlainObject(left) || isPlainObject(right)) {
    if (!isPlainObject(left) || !isPlainObject(right)) return false;
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    return equal(leftKeys, rightKeys) &&
      leftKeys.every((key) => equal(left[key], right[key]));
  }
  return false;
}

function choice(value) {
  return value === MISSING ? { exists: false } : { exists: true, value: clone(value) };
}

function mergeValue(base, local, remote, path, conflicts) {
  if (equal(local, base)) return clone(remote);
  if (equal(remote, base) || equal(local, remote)) return clone(local);

  if (isPlainObject(base) && isPlainObject(local) && isPlainObject(remote)) {
    const merged = {};
    const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
    for (const key of keys) {
      const value = mergeValue(
        Object.hasOwn(base, key) ? base[key] : MISSING,
        Object.hasOwn(local, key) ? local[key] : MISSING,
        Object.hasOwn(remote, key) ? remote[key] : MISSING,
        [...path, key],
        conflicts
      );
      if (value !== MISSING) merged[key] = value;
    }
    return merged;
  }

  if (path.length === 1 && (path[0] === 'workers' || path[0] === 'punchLogs') &&
      Array.isArray(base) && Array.isArray(local) && Array.isArray(remote)) {
    const toMap = (items) => new Map(items.map((item) => [item.id, item]));
    const baseItems = toMap(base);
    const localItems = toMap(local);
    const remoteItems = toMap(remote);
    const ids = new Set([...localItems.keys(), ...remoteItems.keys(), ...baseItems.keys()]);
    const merged = [];
    for (const id of ids) {
      const mergedItem = mergeValue(
        baseItems.has(id) ? baseItems.get(id) : MISSING,
        localItems.has(id) ? localItems.get(id) : MISSING,
        remoteItems.has(id) ? remoteItems.get(id) : MISSING,
        [...path, id],
        conflicts
      );
      if (mergedItem !== MISSING) merged.push(mergedItem);
    }
    return merged;
  }

  if (Array.isArray(base) && Array.isArray(local) && Array.isArray(remote) &&
      base.length === local.length && base.length === remote.length) {
    return base.map((value, index) => mergeValue(
      value,
      local[index],
      remote[index],
      [...path, String(index)],
      conflicts
    ));
  }

  conflicts.push({ path, local: choice(local), remote: choice(remote) });
  return clone(local);
}

export function mergeAttendanceState(base, local, remote) {
  const conflicts = [];
  const state = mergeValue(base, local, remote, [], conflicts);
  return { state, conflicts };
}

export function equalAttendanceState(left, right) {
  return equal(left, right);
}

function assignChoice(target, key, selected) {
  if (!selected.exists) {
    if (Array.isArray(target)) target.splice(Number(key), 1);
    else delete target[key];
    return;
  }
  target[key] = clone(selected.value);
}

export function applyConflictChoice(state, conflict, selected) {
  const [root, ...rest] = conflict.path;
  if ((root === 'workers' || root === 'punchLogs') && rest.length > 0) {
    const [itemId, ...itemPath] = rest;
    if (!Array.isArray(state[root])) state[root] = [];
    const items = state[root];
    const index = items.findIndex((item) => item.id === itemId);
    if (itemPath.length === 0) {
      if (!selected.exists) {
        if (index >= 0) items.splice(index, 1);
      } else if (index >= 0) {
        items[index] = clone(selected.value);
      } else {
        items.push(clone(selected.value));
      }
      return state;
    }
    if (index < 0) {
      if (!selected.exists) return state;
      items.push({ id: itemId });
    }
    const item = items.find((entry) => entry.id === itemId);
    let target = item;
    for (const key of itemPath.slice(0, -1)) {
      if (!isPlainObject(target[key]) && !Array.isArray(target[key])) target[key] = {};
      target = target[key];
    }
    assignChoice(target, itemPath[itemPath.length - 1], selected);
    return state;
  }

  let target = state;
  for (const key of conflict.path.slice(0, -1)) {
    target = target[key];
  }
  assignChoice(target, conflict.path[conflict.path.length - 1], selected);
  return state;
}
