import { useCallback, useRef, useState } from 'react';
import type { UndoOperation } from '@/types/transcript';

const MAX_UNDO = 50;

/**
 * Client-side undo/redo stack.
 * Keeps up to 50 operations and supports Cmd+Z / Cmd+Shift+Z.
 *
 * Generic over the operation type so a caller can carry operations of its own
 * (the transcript editor adds a line delete) alongside the shared ones.
 */
export function useUndoStack<Op = UndoOperation>() {
  const [undoStack, setUndoStack] = useState<Op[]>([]);
  const [redoStack, setRedoStack] = useState<Op[]>([]);
  const undoRef = useRef(undoStack);
  const redoRef = useRef(redoStack);
  undoRef.current = undoStack;
  redoRef.current = redoStack;

  const push = useCallback((op: Op) => {
    setUndoStack(prev => [...prev.slice(-(MAX_UNDO - 1)), op]);
    setRedoStack([]);
  }, []);

  const undo = useCallback((): Op | null => {
    const stack = undoRef.current;
    if (stack.length === 0) return null;
    const op = stack[stack.length - 1];
    setUndoStack(prev => prev.slice(0, -1));
    setRedoStack(prev => [...prev, op]);
    return op;
  }, []);

  const redo = useCallback((): Op | null => {
    const stack = redoRef.current;
    if (stack.length === 0) return null;
    const op = stack[stack.length - 1];
    setRedoStack(prev => prev.slice(0, -1));
    setUndoStack(prev => [...prev, op]);
    return op;
  }, []);

  return {
    push,
    undo,
    redo,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
  };
}
