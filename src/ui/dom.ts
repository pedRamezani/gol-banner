import { setIcon, type IconName } from './icons';

/** The element with this id, checked to be of the expected type. */
export function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`#${id} is missing or has the wrong type`);
  return element;
}

export function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw on a canvas');
  return context;
}

export function radios(name: string): HTMLInputElement[] {
  return Array.from(document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`));
}

export function download(data: BlobPart, type: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

/**
 * Put a text on the clipboard, and say on the button whether that worked. Screen readers hear it
 * from the status.
 */
export function copyText(
  button: HTMLButtonElement,
  text: () => string,
  label: string,
  status: HTMLElement,
  idle: IconName = 'copy',
): void {
  const report = (icon: IconName, result: string): void => {
    setIcon(button, icon, result);
    status.textContent = result;
    setTimeout(() => {
      setIcon(button, idle, label);
      if (status.textContent === result) status.textContent = '';
    }, 1600);
  };
  // Without HTTPS there is no clipboard at all, which throws before there is a promise.
  const write = async (): Promise<void> => navigator.clipboard.writeText(text());
  write().then(
    () => {
      report('check', 'Copied');
    },
    () => {
      report(idle, 'Copy failed');
    },
  );
}
