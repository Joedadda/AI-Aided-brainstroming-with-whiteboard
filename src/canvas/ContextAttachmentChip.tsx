import { Cancel01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { KIND_ICON } from './ContextIcon.tsx';

export function ContextAttachmentChip({ file, image, disabled, onRemove }: {
  file: File;
  image: boolean;
  disabled: boolean;
  onRemove: () => void;
}) {
  const [preview, setPreview] = useState('');
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, image]);

  return (
    <motion.li
      initial={reducedMotion ? false : { opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducedMotion ? undefined : { opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.15, ease: [0.16, 1, 0.3, 1] }}
      className="flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-md border border-line bg-surface-2 ps-1 pe-0.5 text-[12px] text-ink"
    >
      <span className="relative grid size-5 shrink-0 place-items-center rounded-sm text-ink-2">
        <HugeiconsIcon icon={image ? KIND_ICON.image : KIND_ICON.text} aria-hidden size={14} strokeWidth={1.75} />
        {preview && <img src={preview} alt="" onError={(event) => { event.currentTarget.hidden = true; }}
          className="absolute inset-0 size-5 rounded-sm object-cover" />}
      </span>
      <span className="min-w-0 truncate" title={file.name}>{file.name}</span>
      <button
        type="button"
        aria-label={`Remove ${file.name} attachment`}
        disabled={disabled}
        onClick={onRemove}
        className="grid size-6 shrink-0 place-items-center rounded-sm text-ink-2 hover:bg-surface hover:text-ink disabled:opacity-45"
      >
        <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={13} strokeWidth={1.75} />
      </button>
    </motion.li>
  );
}
