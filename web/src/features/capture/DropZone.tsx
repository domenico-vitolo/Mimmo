import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { useOwnerUid } from '../auth/useOwnerUid';
import { attachToSheet, sheetTakesDrops } from './captureDrop';
import { saveCapture } from './saveCapture';
import { useSaveFeedback } from './useSaveFeedback';
import { useToast } from '../../components/toastContext';
import './DropZone.css';

const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;

/** The whole window is a drop zone (MASTER §3.1 desktop, TDD §10.1): drop → upload → capture. */
export function DropZone() {
  const uid = useOwnerUid();
  const feedback = useSaveFeedback();
  const toast = useToast();
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    const enter = (e: DragEvent) => {
      // The open capture sheet takes the files instead (see captureDrop).
      if (!hasFiles(e) || sheetTakesDrops()) return;
      depth.current += 1;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setOver(false);
    };
    const overFn = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setOver(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (!files.length || attachToSheet(files)) return;
      toast({ message: 'Saving…', tone: 'plain' });
      void saveCapture(uid, '', files).then(feedback);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', overFn);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', overFn);
      window.removeEventListener('drop', drop);
    };
  }, [uid, feedback, toast]);

  if (!over) return null;
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div className="drop-card">
        <Upload className="icon" />
        Drop to save to Mimmo
      </div>
    </div>
  );
}
