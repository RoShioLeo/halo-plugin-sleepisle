// Only the user's explicit floating-ball capture can start recognition directly.
({ home, id, kind }) => {
  const current = () => location.origin + location.pathname === home &&
    new URL(location.href).searchParams.get('share') === id;
  if (!current()) return;
  let touched = false;
  const cancel = () => { touched = true; };
  document.addEventListener('pointerdown', cancel, { once: true, capture: true });
  const until = Date.now() + 15000;
  function ready() {
    if (touched || !current() || Date.now() > until) return;
    const dialog = document.querySelector('#captureDialog[open]');
    const button = dialog?.querySelector('#recognize');
    if (dialog && dialog.querySelector('#captureKind')?.value !== kind) return;
    if (button && !button.disabled) {
      button.click();
      return;
    }
    if (!dialog?.querySelector('#aiStatus a')) setTimeout(ready, 150);
  }
  ready();
}
