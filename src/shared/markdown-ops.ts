export interface MarkdownOp {
  start: number;
  deleteCount: number;
  insert: string;
}

export function diffMarkdownOp(before: string, after: string): MarkdownOp | null {
  if (before === after) return null;

  let start = 0;
  const minLength = Math.min(before.length, after.length);
  while (start < minLength && before[start] === after[start]) start++;

  let beforeEnd = before.length;
  let afterEnd = after.length;
  while (beforeEnd > start && afterEnd > start && before[beforeEnd - 1] === after[afterEnd - 1]) {
    beforeEnd--;
    afterEnd--;
  }

  return {
    start,
    deleteCount: beforeEnd - start,
    insert: after.slice(start, afterEnd),
  };
}

export function applyMarkdownOp(content: string, op: MarkdownOp): string {
  assertValidMarkdownOp(content, op);
  return content.slice(0, op.start) + op.insert + content.slice(op.start + op.deleteCount);
}

export function applyMarkdownOps(content: string, ops: MarkdownOp[]): string {
  return ops.reduce((next, op) => applyMarkdownOp(next, op), content);
}

export function transformMarkdownOp(local: MarkdownOp, remote: MarkdownOp): MarkdownOp | null {
  const localEnd = local.start + local.deleteCount;
  const remoteEnd = remote.start + remote.deleteCount;
  const remoteDelta = remote.insert.length - remote.deleteCount;

  if (local.start >= remoteEnd) {
    return { ...local, start: local.start + remoteDelta };
  }

  if (localEnd <= remote.start) {
    return local;
  }

  return null;
}

export function assertValidMarkdownOp(content: string, op: MarkdownOp): void {
  if (!Number.isInteger(op.start) || op.start < 0 || op.start > content.length) {
    throw new Error("Invalid markdown op start");
  }
  if (
    !Number.isInteger(op.deleteCount) ||
    op.deleteCount < 0 ||
    op.start + op.deleteCount > content.length
  ) {
    throw new Error("Invalid markdown op deleteCount");
  }
  if (typeof op.insert !== "string") {
    throw new Error("Invalid markdown op insert");
  }
}
