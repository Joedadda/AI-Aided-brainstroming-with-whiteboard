import { Attachment01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useEffectEvent, useState } from 'react';
import { createPortal } from 'react-dom';

function isFileDrag(transfer: DataTransfer | null): transfer is DataTransfer {
  return Boolean(transfer?.types.includes('Files'));
}

export function FileDrop({ destination, disabled, onFiles }: {
  destination: string;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const canDrop = useEffectEvent(() => !disabled && !document.querySelector('[aria-modal="true"]'));
  const queue = useEffectEvent(onFiles);

  useEffect(() => {
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };

    const clear = () => {
      window.removeEventListener('pointermove', clear, true);
      setDragging(false);
    };

    const over = (event: DragEvent) => {
      const transfer = event.dataTransfer;
      if (!isFileDrag(transfer)) return;
      event.preventDefault();
      const allowed = canDrop();
      transfer.dropEffect = allowed ? 'copy' : 'none';
      setDragging(allowed);
      // Pointer events resume when a native drag ends, even if it sends no dragend to this window.
      if (allowed) window.addEventListener('pointermove', clear, options);
    };

    const leave = (event: DragEvent) => {
      if (event.relatedTarget instanceof Node && document.contains(event.relatedTarget)) return;
      clear();
    };

    const drop = (event: DragEvent) => {
      const transfer = event.dataTransfer;
      if (!isFileDrag(transfer)) return;
      event.preventDefault();
      clear();
      if (transfer.files.length && canDrop()) queue(Array.from(transfer.files));
    };

    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear();
    };

    window.addEventListener('dragenter', over, options);
    window.addEventListener('dragover', over, options);
    window.addEventListener('dragleave', leave, options);
    window.addEventListener('drop', drop, options);
    window.addEventListener('dragend', clear, options);
    window.addEventListener('keydown', cancel, options);
    window.addEventListener('blur', clear, { signal: controller.signal });
    return () => controller.abort();
  }, []);

  const visible = dragging && !disabled;
  return createPortal(
    <div className="file-drop" data-active={visible || undefined} aria-hidden={!visible}>
      <div className="flex flex-col items-center gap-3 px-4 text-center">
        <span className="grid size-14 place-items-center rounded-lg border border-primary-line bg-accent-soft text-accent">
          <HugeiconsIcon icon={Attachment01Icon} aria-hidden size={28} strokeWidth={1.75} />
        </span>
        <div className="space-y-1">
          <p className="text-lg font-semibold text-primary-ink">Drop files here</p>
          <p className="text-[13px] text-ink-2">{destination}</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
