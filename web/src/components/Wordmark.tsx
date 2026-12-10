import './Wordmark.css';

interface WordmarkProps {
  size?: 'display' | 'nav' | 'hero';
  className?: string;
}

/** Lowercase "mimmo" followed by an accent-coloured "." (MASTER §1 Typography). */
export function Wordmark({ size = 'display', className = '' }: WordmarkProps) {
  return (
    <div className={`wordmark wordmark-${size} ${className}`.trim()}>
      mimmo<span className="wordmark-dot">.</span>
    </div>
  );
}
